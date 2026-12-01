import { Router } from 'express';
import { db } from '../db.mjs';
import { applyAnswerGamification, getDailyProgress, getRankInfo, syncMilestones, unlockAchievement } from '../gamification.mjs';

const router = Router();

// Get available papers, modules, subTypes, years, regions
router.get('/meta', (_req, res) => {
  const papers = db.prepare('SELECT id, title, region, year, question_count FROM papers ORDER BY year DESC, id DESC').all();
  const modules = db.prepare('SELECT module, COUNT(*) as count FROM questions GROUP BY module').all();
  const subTypes = db.prepare("SELECT module, sub_type, COUNT(*) AS count FROM questions WHERE sub_type != '' GROUP BY module, sub_type ORDER BY count DESC").all();
  const regions = db.prepare('SELECT DISTINCT region FROM papers ORDER BY region').all().map((r) => r.region);
  const years = db.prepare('SELECT DISTINCT year FROM papers ORDER BY year DESC').all().map((r) => r.year);
  res.json({ papers, modules, subTypes, regions, years });
});

// Query questions for practice or mock exam
router.get('/', (req, res) => {
  const {
    module,
    subType,
    paperId,
    region,
    year,
    limit = '20',
    shuffle = 'false',
    onlyWrong = 'false',
    unansweredOnly = 'false',
    keyword = '',
  } = req.query;

  const conditions = [];
  const params = [];

  if (module && module !== '全部') {
    conditions.push('q.module = ?');
    params.push(module);
  }
  if (subType && subType !== '全部') {
    conditions.push('q.sub_type = ?');
    params.push(subType);
  }
  if (paperId) {
    conditions.push('q.paper_id = ?');
    params.push(Number(paperId));
  }
  if (region && region !== '全部') {
    conditions.push('p.region = ?');
    params.push(region);
  }
  if (year && year !== '全部') {
    conditions.push('p.year = ?');
    params.push(Number(year));
  }
  if (onlyWrong === 'true') {
    conditions.push('wb.wrong_count > 0');
  }
  if (unansweredOnly === 'true') {
    conditions.push('NOT EXISTS (SELECT 1 FROM attempts a WHERE a.question_id = q.id)');
  }
  const kw = String(keyword || '').trim();
  if (kw) {
    const like = `%${kw}%`;
    conditions.push('(q.stem_html LIKE ? OR q.option_a LIKE ? OR q.option_b LIKE ? OR q.option_c LIKE ? OR q.option_d LIKE ?)');
    params.push(like, like, like, like, like);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderClause = shuffle === 'true' ? 'ORDER BY RANDOM()' : 'ORDER BY q.paper_id DESC, q.module, q.order_in_module ASC, q.id ASC';
  const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));
  const fromClause = `
    FROM questions q
    JOIN papers p ON q.paper_id = p.id
    LEFT JOIN wrong_book wb ON q.id = wb.question_id
  `;

  const query = db.prepare(`
    SELECT
      q.*,
      p.title AS paper_title,
      p.region AS paper_region,
      p.year AS paper_year,
      m.content_html AS material_html,
      COALESCE(wb.is_bookmarked, 0) AS is_bookmarked,
      COALESCE(wb.wrong_count, 0) AS wrong_count,
      COALESCE(wb.note, '') AS note,
      COALESCE(wb.error_tags, '[]') AS error_tags
    ${fromClause}
    LEFT JOIN materials m ON q.material_id = m.id
    ${paperId ? `${whereClause} ${orderClause} LIMIT ?` : 'WHERE q.id = ?'}
  `);

  if (paperId) {
    res.json({ questions: query.all(...params, lim) });
    return;
  }

  const ids = db.prepare(`SELECT q.id ${fromClause} ${whereClause} ${orderClause}`).iterate(...params);
  const questions = distinctPracticeQuestions(ids, query, lim);
  res.json({ questions });
});

function distinctPracticeQuestions(ids, questionById, limit) {
  const questions = [];
  const seenMaterials = new Map();

  for (const { id } of ids) {
    const question = questionById.get(id);
    const key = JSON.stringify([
      question.stem_html, question.option_a, question.option_b,
      question.option_c, question.option_d, question.answer,
    ]);
    const material = question.material_html || null;
    const previous = seenMaterials.get(key);
    if (previous && (material === null || previous.has(null) || previous.has(material))) continue;

    if (previous) previous.add(material);
    else seenMaterials.set(key, new Set([material]));
    questions.push(question);
    if (questions.length === limit) break;
  }

  return questions;
}

// Submit a single answer (practice / review)
router.post('/submit', (req, res) => {
  const { questionId, selectedOption, mode = 'practice', durationMs = 0, inputSource = 'keyboard' } = req.body || {};
  const normalized = String(selectedOption || '').trim().toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(normalized)) {
    return res.status(400).json({ error: '无效的选项' });
  }

  const q = db.prepare('SELECT id, answer FROM questions WHERE id = ?').get(Number(questionId));
  if (!q) return res.status(404).json({ error: '题目不存在' });

  const isCorrect = normalized === q.answer ? 1 : 0;

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO attempts (question_id, mode, selected_option, is_correct, duration_ms)
      VALUES (?, ?, ?, ?, ?)
    `).run(q.id, mode, normalized, isCorrect, Number(durationMs) || 0);

    if (!isCorrect) {
      db.prepare(`
        INSERT INTO wrong_book (question_id, wrong_count, ease_factor, interval_days, repetitions, next_review_at, updated_at)
        VALUES (?, 1, 2.5, 0, 0, datetime('now'), datetime('now'))
        ON CONFLICT(question_id) DO UPDATE SET
          wrong_count = wrong_count + 1,
          repetitions = 0,
          interval_days = 0,
          next_review_at = datetime('now'),
          updated_at = datetime('now')
      `).run(q.id);
    }

    const gamification = applyAnswerGamification({ isCorrect: Boolean(isCorrect), inputSource });
    db.exec('COMMIT');

    res.json({
      isCorrect: Boolean(isCorrect),
      correctAnswer: q.answer,
      gamification,
    });
  } catch (err) {
    if (db.inTransaction) db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// Batch settle a mock exam (prevents duplicate attempts when user changes answers mid-exam)
router.post('/mock-submit', (req, res) => {
  const { paperId = null, paperTitle = '全真模拟考试', durationSeconds = 0, inputSource = 'keyboard', totalQuestions: rawTotal, items = [] } = req.body;

  const findQuestion = db.prepare('SELECT id, module, answer FROM questions WHERE id = ?');
  const insertAttempt = db.prepare(`
    INSERT INTO attempts (question_id, mode, selected_option, is_correct, duration_ms)
    VALUES (?, 'mock', ?, ?, ?)
  `);
  const upsertWrong = db.prepare(`
    INSERT INTO wrong_book (question_id, wrong_count, ease_factor, interval_days, repetitions, next_review_at, updated_at)
    VALUES (?, 1, 2.5, 0, 0, datetime('now'), datetime('now'))
    ON CONFLICT(question_id) DO UPDATE SET
      wrong_count = wrong_count + 1,
      repetitions = 0,
      interval_days = 0,
      next_review_at = datetime('now'),
      updated_at = datetime('now')
  `);

  const moduleMap = new Map();
  const resultsMap = {};
  let correctCount = 0;
  let answeredCount = 0;

  db.exec('BEGIN');
  try {
    for (const item of items) {
      const qid = Number(item.questionId);
      const q = findQuestion.get(qid);
      if (!q) continue;

      const selected = String(item.selectedOption || '').toUpperCase();
      if (!selected) continue;

      answeredCount += 1;
      const isCorrect = selected === q.answer ? 1 : 0;
      if (isCorrect) correctCount += 1;

      const durMs = Math.max(0, Number(item.durationMs) || 0);
      insertAttempt.run(qid, selected, isCorrect, durMs);

      if (!isCorrect) {
        upsertWrong.run(qid);
      }

      resultsMap[qid] = {
        selected,
        isCorrect: Boolean(isCorrect),
        correctAnswer: q.answer,
      };

      const modStat = moduleMap.get(q.module) || { module: q.module, total: 0, correct: 0, durationMs: 0 };
      modStat.total += 1;
      if (isCorrect) modStat.correct += 1;
      modStat.durationMs += durMs;
      moduleMap.set(q.module, modStat);
    }

    const totalQuestions = Math.max(answeredCount, Number(rawTotal) || answeredCount);
    const score = totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;
    const moduleBreakdown = Array.from(moduleMap.values()).map((m) => ({
      module: m.module,
      total: m.total,
      correct: m.correct,
      accuracy: m.total > 0 ? Math.round((m.correct / m.total) * 100) : 0,
      avgSeconds: m.total > 0 ? Number((m.durationMs / m.total / 1000).toFixed(1)) : 0,
    }));

    const examRow = db.prepare(`
      INSERT INTO mock_exams (
        paper_id, paper_title, total_questions, answered_count, correct_count,
        score, duration_seconds, module_breakdown_json, answers_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id
    `).get(
      paperId ? Number(paperId) : null,
      String(paperTitle || '全真模拟考试'),
      totalQuestions,
      answeredCount,
      correctCount,
      score,
      Math.max(0, Number(durationSeconds) || 0),
      JSON.stringify(moduleBreakdown),
      JSON.stringify(resultsMap)
    );

    const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
    const completionBonus = answeredCount > 0 ? 50 : 0;
    const xpGain = correctCount * 15 + (answeredCount - correctCount) * 5 + completionBonus;
    const newXp = profile.xp + xpGain;
    const newAnswered = profile.total_answered + answeredCount;
    const newCorrect = profile.total_correct + correctCount;
    const newMocks = profile.mock_exams_completed + (answeredCount > 0 ? 1 : 0);

    db.prepare(`
      UPDATE user_profile
      SET xp = ?, total_answered = ?, total_correct = ?, mock_exams_completed = ?
      WHERE id = 1
    `).run(newXp, newAnswered, newCorrect, newMocks);

    const newlyUnlocked = syncMilestones();
    const check = (cond, code) => {
      if (cond) {
        const a = unlockAchievement(code);
        if (a) newlyUnlocked.push(a);
      }
    };
    check(inputSource === 'gamepad', 'gamepad_hero');
    const daily = getDailyProgress();
    check(daily.goalCompleted, 'daily_goal_done');
    check(daily.streakDays >= 3, 'streak_3');
    check(daily.streakDays >= 7, 'streak_7');

    db.exec('COMMIT');
    res.json({
      examId: examRow.id,
      score,
      totalQuestions,
      answeredCount,
      correctCount,
      moduleBreakdown,
      resultsMap,
      xpGain,
      rank: getRankInfo(newXp),
      newlyUnlocked,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

// List mock exam history
router.get('/mock-history', (_req, res) => {
  const rows = db.prepare(`
    SELECT id, paper_id, paper_title, total_questions, answered_count, correct_count, score, duration_seconds, module_breakdown_json, created_at
    FROM mock_exams
    ORDER BY id DESC
    LIMIT 30
  `).all();

  const history = rows.map((r) => ({
    ...r,
    moduleBreakdown: JSON.parse(r.module_breakdown_json || '[]'),
  }));
  res.json({ history });
});

// Get single mock exam review detail
router.get('/mock-history/:id', (req, res) => {
  const id = Number(req.params.id);
  const exam = db.prepare('SELECT * FROM mock_exams WHERE id = ?').get(id);
  if (!exam) return res.status(404).json({ error: '模考记录不存在' });

  const answersMap = JSON.parse(exam.answers_json || '{}');
  const qIds = Object.keys(answersMap).map((k) => Number(k)).filter(Boolean);

  let questions = [];
  if (exam.paper_id) {
    questions = db.prepare(`
      SELECT q.*, p.title AS paper_title, p.region AS paper_region, p.year AS paper_year,
             m.content_html AS material_html,
             COALESCE(wb.is_bookmarked, 0) AS is_bookmarked,
             COALESCE(wb.wrong_count, 0) AS wrong_count
      FROM questions q
      JOIN papers p ON q.paper_id = p.id
      LEFT JOIN materials m ON q.material_id = m.id
      LEFT JOIN wrong_book wb ON q.id = wb.question_id
      WHERE q.paper_id = ?
      ORDER BY q.module, q.order_in_module ASC, q.id ASC
    `).all(exam.paper_id);
  } else if (qIds.length > 0) {
    const placeholders = qIds.map(() => '?').join(',');
    questions = db.prepare(`
      SELECT q.*, p.title AS paper_title, p.region AS paper_region, p.year AS paper_year,
             m.content_html AS material_html,
             COALESCE(wb.is_bookmarked, 0) AS is_bookmarked,
             COALESCE(wb.wrong_count, 0) AS wrong_count
      FROM questions q
      JOIN papers p ON q.paper_id = p.id
      LEFT JOIN materials m ON q.material_id = m.id
      LEFT JOIN wrong_book wb ON q.id = wb.question_id
      WHERE q.id IN (${placeholders})
    `).all(...qIds);
  }

  res.json({
    exam: {
      ...exam,
      moduleBreakdown: JSON.parse(exam.module_breakdown_json || '[]'),
      answers: answersMap,
    },
    questions,
  });
});

// Legacy mock-complete endpoint kept for compatibility
router.post('/mock-complete', (_req, res) => {
  db.prepare('UPDATE user_profile SET mock_exams_completed = mock_exams_completed + 1 WHERE id = 1').run();
  res.json({ ok: true, newlyUnlocked: syncMilestones() });
});

// Practice session completion check (e.g. 10+ all correct)
router.post('/session-complete', (req, res) => {
  const { total = 0, correct = 0, mode = 'practice' } = req.body;
  const newlyUnlocked = [];
  if (mode === 'practice' && Number(total) >= 10 && Number(correct) === Number(total)) {
    const unlocked = unlockAchievement('module_perfect_10');
    if (unlocked) newlyUnlocked.push(unlocked);
  }
  res.json({ ok: true, newlyUnlocked });
});

export default router;
