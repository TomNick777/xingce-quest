import { Router } from 'express';
import { db } from '../db.mjs';
import { unlockAchievement } from '../gamification.mjs';
import { calculateSm2 } from '../sm2.mjs';

const router = Router();

function stripHtmlPlain(html) {
  if (!html) return '';
  return html
    .replace(/<img[^>]*src="([^"]+)"[^>]*>/gi, '[图片]')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildWrongBookFilter({ filter = 'due', module = '全部', subType = '全部', tag = '', keyword = '' }) {
  const conditions = [];
  const params = [];

  if (filter === 'due') {
    conditions.push("wb.wrong_count > 0 AND wb.next_review_at <= datetime('now')");
  } else if (filter === 'wrong') {
    conditions.push('wb.wrong_count > 0');
  } else if (filter === 'bookmarked') {
    conditions.push('wb.is_bookmarked = 1');
  }

  if (module && module !== '全部') {
    conditions.push('q.module = ?');
    params.push(module);
  }
  if (subType && subType !== '全部') {
    conditions.push('q.sub_type = ?');
    params.push(subType);
  }
  if (tag && tag !== '全部') {
    const escapedTag = String(tag).replace(/[\\%_]/g, '\\$&');
    conditions.push("wb.error_tags LIKE ? ESCAPE '\\'");
    params.push(`%"${escapedTag}"%`);
  }
  const kw = String(keyword || '').trim();
  if (kw) {
    const like = `%${kw}%`;
    conditions.push('(q.stem_html LIKE ? OR wb.note LIKE ?)');
    params.push(like, like);
  }

  return {
    whereClause: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

// Get SM-2 due queue or all wrong/bookmarked questions with optional filters
router.get('/', (req, res) => {
  const { filter = 'due', module = '全部', subType = '全部', tag = '', keyword = '' } = req.query;
  const { whereClause, params } = buildWrongBookFilter({ filter, module, subType, tag, keyword });

  const rows = db.prepare(`
    SELECT
      q.*,
      p.title AS paper_title,
      p.region AS paper_region,
      p.year AS paper_year,
      m.content_html AS material_html,
      wb.wrong_count,
      wb.ease_factor,
      wb.interval_days,
      wb.repetitions,
      wb.next_review_at,
      wb.is_bookmarked,
      wb.note,
      wb.error_tags
    FROM wrong_book wb
    JOIN questions q ON wb.question_id = q.id
    JOIN papers p ON q.paper_id = p.id
    LEFT JOIN materials m ON q.material_id = m.id
    ${whereClause}
    ORDER BY wb.next_review_at ASC, wb.wrong_count DESC
  `).all(...params);

  const dueCountRow = db.prepare("SELECT COUNT(*) AS cnt FROM wrong_book WHERE wrong_count > 0 AND next_review_at <= datetime('now')").get();
  const wrongCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM wrong_book WHERE wrong_count > 0').get();
  const bookmarkCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM wrong_book WHERE is_bookmarked = 1').get();
  const modules = db.prepare(`
    SELECT DISTINCT q.module
    FROM wrong_book wb
    JOIN questions q ON wb.question_id = q.id
    WHERE wb.wrong_count > 0 OR wb.is_bookmarked = 1
    ORDER BY q.module
  `).all().map((r) => r.module);

  res.json({
    questions: rows,
    counts: {
      due: dueCountRow.cnt,
      wrong: wrongCountRow.cnt,
      bookmarked: bookmarkCountRow.cnt,
    },
    modules,
  });
});

// Toggle bookmark
router.post('/bookmark', (req, res) => {
  const { questionId, bookmarked } = req.body || {};
  const qid = Number(questionId);
  const exists = db.prepare('SELECT 1 FROM questions WHERE id = ?').get(qid);
  if (!exists) return res.status(404).json({ error: '题目不存在' });
  const val = bookmarked ? 1 : 0;

  db.prepare(`
    INSERT INTO wrong_book (question_id, wrong_count, is_bookmarked, updated_at)
    VALUES (?, 0, ?, datetime('now'))
    ON CONFLICT(question_id) DO UPDATE SET
      is_bookmarked = excluded.is_bookmarked,
      updated_at = datetime('now')
  `).run(qid, val);

  res.json({ ok: true, isBookmarked: Boolean(val) });
});

// Save personal note and error tags
router.post('/note', (req, res) => {
  const { questionId, note = '', errorTags = [] } = req.body || {};
  const qid = Number(questionId);
  const exists = db.prepare('SELECT 1 FROM questions WHERE id = ?').get(qid);
  if (!exists) return res.status(404).json({ error: '题目不存在' });
  const tagsJson = JSON.stringify(Array.isArray(errorTags) ? errorTags : []);

  db.prepare(`
    INSERT INTO wrong_book (question_id, wrong_count, note, error_tags, updated_at)
    VALUES (?, 0, ?, ?, datetime('now'))
    ON CONFLICT(question_id) DO UPDATE SET
      note = excluded.note,
      error_tags = excluded.error_tags,
      updated_at = datetime('now')
  `).run(qid, String(note || ''), tagsJson);

  res.json({ ok: true, note: String(note || ''), errorTags: JSON.parse(tagsJson) });
});

// SM-2 review rating: quality in [1 (重来), 3 (困难), 4 (良好), 5 (掌握)]
router.post('/review', (req, res) => {
  const { questionId, quality } = req.body || {};
  const qid = Number(questionId);
  const parsedQ = Number(quality);
  const qScore = Number.isFinite(parsedQ) ? Math.min(5, Math.max(0, parsedQ)) : 3;

  const existing = db.prepare('SELECT * FROM wrong_book WHERE question_id = ?').get(qid);
  if (!existing) {
    return res.status(404).json({ error: '该题目不在错题本中' });
  }

  const next = calculateSm2({
    easeFactor: existing.ease_factor,
    intervalDays: existing.interval_days,
    repetitions: existing.repetitions,
    quality: qScore,
  });

  db.prepare(`
    UPDATE wrong_book
    SET ease_factor = ?,
        interval_days = ?,
        repetitions = ?,
        last_reviewed_at = datetime('now'),
        next_review_at = datetime('now', '+' || ? || ' days'),
        updated_at = datetime('now')
    WHERE question_id = ?
  `).run(next.easeFactor, next.intervalDays, next.repetitions, next.intervalDays, qid);

  let unlocked = null;
  if (qScore >= 4) {
    unlocked = unlockAchievement('wrong_master');
  }

  res.json({
    ok: true,
    intervalDays: next.intervalDays,
    easeFactor: next.easeFactor,
    repetitions: next.repetitions,
    newlyUnlocked: unlocked ? [unlocked] : [],
  });
});

// Export wrongbook as Markdown or JSON
router.get('/export', (req, res) => {
  const { format = 'md', filter: rawFilter = 'wrong' } = req.query;
  const filter = ['due', 'wrong', 'bookmarked'].includes(String(rawFilter)) ? String(rawFilter) : 'due';
  const { whereClause, params } = buildWrongBookFilter({ filter });

  const rows = db.prepare(`
    SELECT
      q.*,
      p.title AS paper_title,
      m.content_html AS material_html,
      wb.wrong_count,
      wb.note,
      wb.error_tags
    FROM wrong_book wb
    JOIN questions q ON wb.question_id = q.id
    JOIN papers p ON q.paper_id = p.id
    LEFT JOIN materials m ON q.material_id = m.id
    ${whereClause}
    ORDER BY wb.wrong_count DESC, q.id ASC
  `).all(...params);

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="xingce-wrongbook-${filter}.json"`);
    return res.send(JSON.stringify(rows, null, 2));
  }

  const lines = [`# XingceQuest 错题本导出（${filter} · 共 ${rows.length} 题）\n`];
  rows.forEach((q, idx) => {
    let tags = [];
    try {
      tags = JSON.parse(q.error_tags || '[]');
    } catch {
      tags = [];
    }
    lines.push(`## ${idx + 1}. [${q.module}${q.sub_type ? ` · ${q.sub_type}` : ''}] ${q.paper_title}`);
    if (q.wrong_count) lines.push(`- 累计错次：${q.wrong_count}`);
    if (tags.length) lines.push(`- 错因标签：${tags.join('、')}`);
    if (q.note) lines.push(`- 个人笔记：${q.note}`);
    if (q.material_html) lines.push(`\n**给定材料**\n\n${stripHtmlPlain(q.material_html)}`);
    lines.push(`\n**题干**\n\n${stripHtmlPlain(q.stem_html)}`);
    lines.push(
      `\n- A. ${stripHtmlPlain(q.option_a)}\n- B. ${stripHtmlPlain(q.option_b)}\n- C. ${stripHtmlPlain(q.option_c)}\n- D. ${stripHtmlPlain(q.option_d)}`
    );
    lines.push(`\n**正确答案**：${q.answer}`);
    if (q.official_explanation_html) {
      lines.push(`\n**官方解析**\n\n${stripHtmlPlain(q.official_explanation_html)}`);
    }
    lines.push('\n---\n');
  });

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="xingce-wrongbook-${filter}.md"`);
  return res.send(lines.join('\n'));
});

// Remove from wrong book (reset wrong_count to 0)
router.delete('/:questionId', (req, res) => {
  const qid = Number(req.params.questionId);
  db.prepare('UPDATE wrong_book SET wrong_count = 0 WHERE question_id = ?').run(qid);
  res.json({ ok: true });
});

export default router;
