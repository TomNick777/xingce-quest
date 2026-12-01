import { Router } from 'express';
import { db } from '../db.mjs';
import { getDailyProgress, getProfileWithAchievements } from '../gamification.mjs';

const router = Router();

router.get('/', (_req, res) => {
  const profile = getProfileWithAchievements();
  const dailyProgress = getDailyProgress();

  const moduleStats = db.prepare(`
    SELECT
      q.module,
      COUNT(a.id) AS total_attempts,
      SUM(a.is_correct) AS correct_attempts,
      ROUND(AVG(a.duration_ms) / 1000.0, 1) AS avg_seconds
    FROM attempts a
    JOIN questions q ON a.question_id = q.id
    GROUP BY q.module
    ORDER BY total_attempts DESC
  `).all();

  const weakSubTypes = db.prepare(`
    SELECT
      q.module,
      q.sub_type,
      COUNT(a.id) AS total_attempts,
      SUM(a.is_correct) AS correct_attempts,
      ROUND(100.0 * SUM(a.is_correct) / COUNT(a.id), 1) AS accuracy
    FROM attempts a
    JOIN questions q ON a.question_id = q.id
    WHERE q.sub_type != ''
    GROUP BY q.module, q.sub_type
    HAVING total_attempts >= 1 AND SUM(a.is_correct) < COUNT(a.id)
    ORDER BY accuracy ASC, total_attempts DESC
    LIMIT 10
  `).all();

  const heatmap = db.prepare(`
    SELECT
      date(created_at, 'localtime') AS day,
      COUNT(*) AS count,
      SUM(is_correct) AS correct
    FROM attempts
    WHERE created_at >= datetime('now', '-90 days')
    GROUP BY day
    ORDER BY day ASC
  `).all();

  const trend = db.prepare(`
    SELECT
      date(created_at, 'localtime') AS day,
      COUNT(*) AS count,
      ROUND(100.0 * SUM(is_correct) / COUNT(*), 1) AS accuracy,
      ROUND(AVG(duration_ms) / 1000.0, 1) AS avg_seconds
    FROM attempts
    WHERE created_at >= datetime('now', '-14 days')
    GROUP BY day
    ORDER BY day ASC
  `).all();

  const mockHistory = db.prepare(`
    SELECT id, paper_id, paper_title, total_questions, answered_count, correct_count, score, duration_seconds, module_breakdown_json, datetime(created_at, 'localtime') AS created_at
    FROM mock_exams
    ORDER BY id DESC
    LIMIT 10
  `).all().map((r) => ({
    ...r,
    moduleBreakdown: JSON.parse(r.module_breakdown_json || '[]'),
  }));

  const diagnoses = db.prepare(`
    SELECT id, report_md, model, datetime(created_at, 'localtime') AS created_at
    FROM ai_diagnoses
    ORDER BY id DESC
    LIMIT 10
  `).all();

  const dueCount = db.prepare("SELECT COUNT(*) AS cnt FROM wrong_book WHERE wrong_count > 0 AND next_review_at <= datetime('now')").get().cnt;
  const totalQuestions = db.prepare('SELECT COUNT(*) AS cnt FROM questions').get().cnt;
  const totalPapers = db.prepare('SELECT COUNT(*) AS cnt FROM papers').get().cnt;

  res.json({
    profile,
    dailyProgress,
    moduleStats,
    weakSubTypes,
    heatmap,
    trend,
    mockHistory,
    diagnoses,
    dueCount,
    library: { totalQuestions, totalPapers },
  });
});

export default router;
