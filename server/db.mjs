import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const IMAGES_DIR = path.join(DATA_DIR, 'images');
export const REPO_DIR = path.join(DATA_DIR, 'xingcezhenti-repo');
export const DB_PATH = process.env.XINGCE_DB_PATH || path.join(DATA_DIR, 'xingce.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(IMAGES_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS papers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL UNIQUE,
    region TEXT NOT NULL DEFAULT '未知',
    year INTEGER NOT NULL DEFAULT 2026,
    question_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paper_id INTEGER NOT NULL,
    module TEXT NOT NULL,
    material_index INTEGER NOT NULL,
    content_html TEXT NOT NULL,
    UNIQUE(paper_id, module, material_index),
    FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    qid TEXT NOT NULL,
    paper_id INTEGER NOT NULL,
    module TEXT NOT NULL,
    sub_type TEXT NOT NULL DEFAULT '',
    material_id INTEGER,
    order_in_module INTEGER NOT NULL DEFAULT 0,
    stem_html TEXT NOT NULL,
    option_a TEXT NOT NULL,
    option_b TEXT NOT NULL,
    option_c TEXT NOT NULL,
    option_d TEXT NOT NULL,
    answer TEXT NOT NULL,
    official_explanation_html TEXT NOT NULL DEFAULT '',
    UNIQUE(paper_id, module, qid),
    FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_questions_module ON questions(module);
  CREATE INDEX IF NOT EXISTS idx_questions_paper ON questions(paper_id);
  CREATE INDEX IF NOT EXISTS idx_questions_sub_type ON questions(sub_type);

  CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL,
    mode TEXT NOT NULL DEFAULT 'practice',
    selected_option TEXT NOT NULL,
    is_correct INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_attempts_question ON attempts(question_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_created ON attempts(created_at);

  CREATE TABLE IF NOT EXISTS wrong_book (
    question_id INTEGER PRIMARY KEY,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    ease_factor REAL NOT NULL DEFAULT 2.5,
    interval_days INTEGER NOT NULL DEFAULT 0,
    repetitions INTEGER NOT NULL DEFAULT 0,
    next_review_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_reviewed_at TEXT,
    is_bookmarked INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_cache (
    question_id INTEGER PRIMARY KEY,
    analysis_md TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_chats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    xp INTEGER NOT NULL DEFAULT 0,
    current_combo INTEGER NOT NULL DEFAULT 0,
    max_combo INTEGER NOT NULL DEFAULT 0,
    total_answered INTEGER NOT NULL DEFAULT 0,
    total_correct INTEGER NOT NULL DEFAULT 0,
    mock_exams_completed INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS achievements (
    code TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'trophy',
    unlocked_at TEXT
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mock_exams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paper_id INTEGER,
    paper_title TEXT NOT NULL,
    total_questions INTEGER NOT NULL,
    answered_count INTEGER NOT NULL,
    correct_count INTEGER NOT NULL,
    score REAL NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    module_breakdown_json TEXT NOT NULL DEFAULT '[]',
    answers_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS ai_diagnoses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_md TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    stats_snapshot_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Backward-compatible migration for wrong_book
const wrongBookCols = db.prepare('PRAGMA table_info(wrong_book)').all().map((c) => c.name);
if (!wrongBookCols.includes('note')) {
  db.exec("ALTER TABLE wrong_book ADD COLUMN note TEXT NOT NULL DEFAULT ''");
}
if (!wrongBookCols.includes('error_tags')) {
  db.exec("ALTER TABLE wrong_book ADD COLUMN error_tags TEXT NOT NULL DEFAULT '[]'");
}

// Ensure singleton user profile
db.prepare(`
  INSERT OR IGNORE INTO user_profile (id, xp, current_combo, max_combo, total_answered, total_correct, mock_exams_completed)
  VALUES (1, 0, 0, 0, 0, 0, 0)
`).run();

// Default settings
const defaultSettings = {
  ai_base_url: 'https://api.deepseek.com/v1',
  ai_api_key: '',
  ai_model: 'deepseek-chat',
  ai_vision_enabled: 'false',
  gamepad_mode: 'focus', // 'focus' | 'direct'
  gamepad_rumble: 'true',
  sound_enabled: 'true',
  font_scale: 'normal', // 'normal' | 'couch'
  daily_goal: '30',
  question_time_warn_sec: '50',
};

const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(defaultSettings)) {
  insertSetting.run(k, v);
}

export function maskApiKey(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

export function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function setSettings(entries, { useTransaction = true } = {}) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const manageTx = useTransaction && !db.inTransaction;
  if (manageTx) db.exec('BEGIN');
  try {
    for (const [k, v] of Object.entries(entries)) {
      if (v !== undefined && v !== null) {
        stmt.run(k, String(v));
      }
    }
    if (manageTx) db.exec('COMMIT');
  } catch (err) {
    if (manageTx && db.inTransaction) db.exec('ROLLBACK');
    throw err;
  }
}
