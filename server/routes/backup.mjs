import { syncMilestones } from '../gamification.mjs';
import { Router } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, DB_PATH, getAllSettings, setSettings } from '../db.mjs';

const router = Router();

function toSqliteUtc(value) {
  const d = value ? new Date(value) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return safe.toISOString().slice(0, 19).replace('T', ' ');
}

// Download SQLite database snapshot safely
router.get('/db', (_req, res) => {
  const tmpFile = path.join(os.tmpdir(), `xingce-backup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`);
  try {
    const escaped = tmpFile.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    res.download(tmpFile, `xingce-backup-${new Date().toISOString().slice(0, 10)}.db`, (err) => {
      fs.rmSync(tmpFile, { force: true });
      if (err && !res.headersSent) {
        res.status(500).json({ error: err.message });
      }
    });
  } catch (err) {
    fs.rmSync(tmpFile, { force: true });
    // Fallback: checkpoint WAL and copy directly
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      res.download(DB_PATH, `xingce-backup-${new Date().toISOString().slice(0, 10)}.db`);
    } catch (fallbackErr) {
      res.status(500).json({ error: fallbackErr.message || err.message });
    }
  }
});

// Export user learning data as JSON (excluding API key)
router.get('/export-json', (_req, res) => {
  const settings = getAllSettings();
  delete settings.ai_api_key;

  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    user_profile: db.prepare('SELECT * FROM user_profile WHERE id = 1').get(),
    achievements: db.prepare('SELECT * FROM achievements').all(),
    attempts: db.prepare('SELECT * FROM attempts').all(),
    wrong_book: db.prepare('SELECT * FROM wrong_book').all(),
    mock_exams: db.prepare('SELECT * FROM mock_exams').all(),
    ai_cache: db.prepare('SELECT * FROM ai_cache').all(),
    ai_chats: db.prepare('SELECT * FROM ai_chats').all(),
    ai_diagnoses: db.prepare('SELECT * FROM ai_diagnoses').all(),
    settings,
  };

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="xingce-learning-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

// Restore / merge user learning data from JSON
router.post('/import-json', (req, res) => {
  const data = req.body;
  if (!data || typeof data !== 'object') {
    return res.status(400).json({ error: '无效的备份 JSON 数据' });
  }

  const validQids = new Set(db.prepare('SELECT id FROM questions').all().map((r) => r.id));
  let restoredAttempts = 0;
  let restoredWrongBook = 0;
  let restoredMocks = 0;

  db.exec('BEGIN');
  try {
    if (data.user_profile) {
      const p = data.user_profile;
      db.prepare(`
        UPDATE user_profile
        SET xp = MAX(xp, ?),
            current_combo = ?,
            max_combo = MAX(max_combo, ?),
            total_answered = MAX(total_answered, ?),
            total_correct = MAX(total_correct, ?),
            mock_exams_completed = MAX(mock_exams_completed, ?)
        WHERE id = 1
      `).run(
        Number(p.xp) || 0,
        Number(p.current_combo) || 0,
        Number(p.max_combo) || 0,
        Number(p.total_answered) || 0,
        Number(p.total_correct) || 0,
        Number(p.mock_exams_completed) || 0
      );
    }

    if (Array.isArray(data.achievements)) {
      const stmt = db.prepare('UPDATE achievements SET unlocked_at = COALESCE(unlocked_at, ?) WHERE code = ?');
      for (const a of data.achievements) {
        if (a.unlocked_at && a.code) stmt.run(a.unlocked_at, a.code);
      }
    }

    if (Array.isArray(data.wrong_book)) {
      const stmt = db.prepare(`
        INSERT INTO wrong_book (question_id, wrong_count, ease_factor, interval_days, repetitions, next_review_at, last_reviewed_at, is_bookmarked, note, error_tags, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(question_id) DO UPDATE SET
          wrong_count = MAX(wrong_count, excluded.wrong_count),
          ease_factor = CASE
            WHEN excluded.last_reviewed_at IS NOT NULL AND (wrong_book.last_reviewed_at IS NULL OR excluded.last_reviewed_at > wrong_book.last_reviewed_at)
            THEN excluded.ease_factor ELSE wrong_book.ease_factor END,
          interval_days = CASE
            WHEN excluded.last_reviewed_at IS NOT NULL AND (wrong_book.last_reviewed_at IS NULL OR excluded.last_reviewed_at > wrong_book.last_reviewed_at)
            THEN excluded.interval_days ELSE wrong_book.interval_days END,
          repetitions = CASE
            WHEN excluded.last_reviewed_at IS NOT NULL AND (wrong_book.last_reviewed_at IS NULL OR excluded.last_reviewed_at > wrong_book.last_reviewed_at)
            THEN excluded.repetitions ELSE wrong_book.repetitions END,
          next_review_at = CASE
            WHEN excluded.last_reviewed_at IS NOT NULL AND (wrong_book.last_reviewed_at IS NULL OR excluded.last_reviewed_at > wrong_book.last_reviewed_at)
            THEN excluded.next_review_at ELSE wrong_book.next_review_at END,
          last_reviewed_at = CASE
            WHEN excluded.last_reviewed_at IS NOT NULL AND (wrong_book.last_reviewed_at IS NULL OR excluded.last_reviewed_at > wrong_book.last_reviewed_at)
            THEN excluded.last_reviewed_at ELSE wrong_book.last_reviewed_at END,
          is_bookmarked = MAX(is_bookmarked, excluded.is_bookmarked),
          note = CASE WHEN excluded.note != '' THEN excluded.note ELSE wrong_book.note END,
          error_tags = CASE WHEN excluded.error_tags != '[]' THEN excluded.error_tags ELSE wrong_book.error_tags END,
          updated_at = excluded.updated_at
      `);
      for (const wb of data.wrong_book) {
        if (!validQids.has(Number(wb.question_id))) continue;
        stmt.run(
          Number(wb.question_id),
          Number(wb.wrong_count) || 0,
          Number(wb.ease_factor) || 2.5,
          Number(wb.interval_days) || 0,
          Number(wb.repetitions) || 0,
          wb.next_review_at ? toSqliteUtc(wb.next_review_at) : toSqliteUtc(),
          wb.last_reviewed_at ? toSqliteUtc(wb.last_reviewed_at) : null,
          Number(wb.is_bookmarked) || 0,
          String(wb.note || ''),
          String(wb.error_tags || '[]'),
          wb.updated_at ? toSqliteUtc(wb.updated_at) : toSqliteUtc()
        );
        restoredWrongBook += 1;
      }
    }

    if (Array.isArray(data.attempts)) {
      const existsStmt = db.prepare(`
        SELECT 1 FROM attempts WHERE question_id = ? AND selected_option = ? AND created_at = ? LIMIT 1
      `);
      const stmt = db.prepare(`
        INSERT INTO attempts (question_id, mode, selected_option, is_correct, duration_ms, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const a of data.attempts) {
        const qid = Number(a.question_id);
        if (!validQids.has(qid)) continue;
        const selected = String(a.selected_option || '');
        const createdAt = a.created_at ? String(a.created_at) : toSqliteUtc();
        if (existsStmt.get(qid, selected, createdAt)) continue;
        stmt.run(
          qid,
          String(a.mode || 'practice'),
          selected,
          Number(a.is_correct) ? 1 : 0,
          Number(a.duration_ms) || 0,
          createdAt
        );
        restoredAttempts += 1;
      }
    }

    if (Array.isArray(data.mock_exams)) {
      const existsStmt = db.prepare(`
        SELECT 1 FROM mock_exams WHERE paper_id IS ? AND created_at = ? LIMIT 1
      `);
      const stmt = db.prepare(`
        INSERT INTO mock_exams (paper_id, paper_title, total_questions, answered_count, correct_count, score, duration_seconds, module_breakdown_json, answers_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const m of data.mock_exams) {
        const paperId = m.paper_id ? Number(m.paper_id) : null;
        const createdAt = m.created_at ? String(m.created_at) : toSqliteUtc();
        if (existsStmt.get(paperId, createdAt)) continue;
        stmt.run(
          paperId,
          String(m.paper_title || '模拟考试'),
          Number(m.total_questions) || 0,
          Number(m.answered_count) || 0,
          Number(m.correct_count) || 0,
          Number(m.score) || 0,
          Number(m.duration_seconds) || 0,
          String(m.module_breakdown_json || '[]'),
          String(m.answers_json || '{}'),
          createdAt
        );
        restoredMocks += 1;
      }
    }

    if (Array.isArray(data.ai_cache)) {
      const stmt = db.prepare(`
        INSERT OR IGNORE INTO ai_cache (question_id, analysis_md, model, created_at)
        VALUES (?, ?, ?, ?)
      `);
      for (const c of data.ai_cache) {
        const qid = Number(c.question_id);
        if (!validQids.has(qid) || !c.analysis_md) continue;
        stmt.run(qid, String(c.analysis_md), String(c.model || ''), c.created_at ? String(c.created_at) : toSqliteUtc());
      }
    }

    if (Array.isArray(data.ai_chats)) {
      const existsStmt = db.prepare(`
        SELECT 1 FROM ai_chats WHERE question_id = ? AND role = ? AND content = ? AND created_at = ? LIMIT 1
      `);
      const stmt = db.prepare(`
        INSERT INTO ai_chats (question_id, role, content, created_at)
        VALUES (?, ?, ?, ?)
      `);
      for (const c of data.ai_chats) {
        const qid = Number(c.question_id);
        if (!validQids.has(qid) || !c.content) continue;
        const role = String(c.role || 'user');
        const content = String(c.content);
        const createdAt = c.created_at ? String(c.created_at) : toSqliteUtc();
        if (existsStmt.get(qid, role, content, createdAt)) continue;
        stmt.run(qid, role, content, createdAt);
      }
    }

    if (Array.isArray(data.ai_diagnoses)) {
      const existsStmt = db.prepare(`
        SELECT 1 FROM ai_diagnoses WHERE report_md = ? AND created_at = ? LIMIT 1
      `);
      const stmt = db.prepare(`
        INSERT INTO ai_diagnoses (report_md, model, created_at)
        VALUES (?, ?, ?)
      `);
      for (const d of data.ai_diagnoses) {
        if (!d.report_md) continue;
        const reportMd = String(d.report_md);
        const createdAt = d.created_at ? String(d.created_at) : toSqliteUtc();
        if (existsStmt.get(reportMd, createdAt)) continue;
        stmt.run(reportMd, String(d.model || ''), createdAt);
      }
    }

    if (data.settings && typeof data.settings === 'object') {
      const safeSettings = { ...data.settings };
      delete safeSettings.ai_api_key;
      setSettings(safeSettings, { useTransaction: false });
    }

    syncMilestones();
    db.exec('COMMIT');
    res.json({
      ok: true,
      restored: { attempts: restoredAttempts, wrongBook: restoredWrongBook, mockExams: restoredMocks },
    });
  } catch (err) {
    if (db.inTransaction) db.exec('ROLLBACK');
    res.status(500).json({ error: `恢复失败：${err.message}` });
  }
});

export default router;
