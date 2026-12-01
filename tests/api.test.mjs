import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDb = path.join(os.tmpdir(), `xingce-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.db`);
process.env.XINGCE_DB_PATH = tmpDb;

const { createApp } = await import('../server/index.mjs');
const { db } = await import('../server/db.mjs');

const app = createApp();
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}`;

async function req(urlPath, options = {}) {
  const res = await fetch(`${BASE}${urlPath}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, data: json };
}

test.after(() => {
  server.close();
  try { db.close(); } catch {}
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${tmpDb}${suffix}`, { force: true });
  }
});

test('API health, settings masking, custom import, mock batch submit, wrongbook note & backup', async () => {
  // 1. Health
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);

  // 2. Settings API Key masking
  const saveKey = await req('/api/settings', {
    method: 'POST',
    body: JSON.stringify({ ai_api_key: 'sk-1234567890abcdef' }),
  });
  assert.equal(saveKey.status, 200);
  assert.equal(saveKey.data.settings.ai_api_key, '');
  assert.equal(saveKey.data.settings.has_api_key, true);
  assert.equal(saveKey.data.settings.ai_api_key_masked, 'sk-1****cdef');

  const getSettings = await req('/api/settings');
  assert.equal(getSettings.data.settings.ai_api_key, '');
  assert.equal(getSettings.data.settings.ai_api_key_masked, 'sk-1****cdef');

  // 3. Custom JSON question import
  const imp = await req('/api/settings/import/custom', {
    method: 'POST',
    body: JSON.stringify({
      format: 'json',
      paperTitle: '自动化测试卷',
      module: '常识判断',
      content: JSON.stringify([
        {
          subType: '科技常识',
          stem: '测试题目一：光速约为多少？',
          optionA: '30万千米/秒',
          optionB: '3万千米/秒',
          optionC: '300千米/秒',
          optionD: '3000千米/秒',
          answer: 'A',
          explanation: '真空中光速约为30万千米每秒。',
        },
        {
          subType: '历史常识',
          stem: '测试题目二：四大发明不包括？',
          optionA: '造纸术',
          optionB: '指南针',
          optionC: '地动仪',
          optionD: '火药',
          answer: 'C',
        },
      ]),
    }),
  });
  assert.equal(imp.status, 200);
  assert.equal(imp.data.importedCount, 2);

  // 4. Query questions with unansweredOnly
  const qRes = await req('/api/questions?unansweredOnly=true&limit=10');
  assert.equal(qRes.status, 200);
  assert.equal(qRes.data.questions.length, 2);
  const [q1, q2] = qRes.data.questions;

  // 5. Mock batch submit (verify 1 attempt per question, no duplicates)
  const mockSub = await req('/api/questions/mock-submit', {
    method: 'POST',
    body: JSON.stringify({
      paperId: q1.paper_id,
      paperTitle: '自动化测试卷',
      durationSeconds: 120,
      totalQuestions: 2,
      items: [
        { questionId: q1.id, selectedOption: 'A', durationMs: 4000 },
        { questionId: q2.id, selectedOption: 'A', durationMs: 5000 }, // wrong, correct is C
      ],
    }),
  });
  assert.equal(mockSub.status, 200);
  assert.equal(mockSub.data.correctCount, 1);
  assert.equal(mockSub.data.score, 50);

  const attemptCount = db.prepare('SELECT COUNT(*) AS cnt FROM attempts').get().cnt;
  assert.equal(attemptCount, 2);

  // unansweredOnly should now be empty
  const qAfter = await req('/api/questions?unansweredOnly=true&limit=10');
  assert.equal(qAfter.data.questions.length, 0);

  // 6. Wrongbook note, tags & export
  const noteRes = await req('/api/wrongbook/note', {
    method: 'POST',
    body: JSON.stringify({ questionId: q2.id, note: '地动仪是张衡发明', errorTags: ['记忆模糊'] }),
  });
  assert.equal(noteRes.status, 200);

  const wbExport = await req('/api/wrongbook/export?format=md&filter=wrong');
  assert.equal(wbExport.status, 200);
  assert.ok(wbExport.data.includes('地动仪是张衡发明'));
  assert.ok(wbExport.data.includes('记忆模糊'));

  // 7. Stats & Mock History
  const stats = await req('/api/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.data.mockHistory.length, 1);
  assert.ok(stats.data.dailyProgress.todayAnswered >= 2);

  // 8. Backup JSON export (should not contain ai_api_key)
  const backupJson = await req('/api/backup/export-json');
  assert.equal(backupJson.status, 200);
  assert.equal(backupJson.data.settings.ai_api_key, undefined);
  assert.equal(backupJson.data.mock_exams.length, 1);

  // 9. Backup JSON import with settings & idempotency
  const importRes = await req('/api/backup/import-json', {
    method: 'POST',
    body: JSON.stringify(backupJson.data),
  });
  assert.equal(importRes.status, 200);
  assert.equal(importRes.data.ok, true);
  assert.equal(importRes.data.restored.attempts, 0);
  assert.equal(importRes.data.restored.mockExams, 0);

  // 10. Input validation & security checks
  const badSubmit = await req('/api/questions/submit', {
    method: 'POST',
    body: JSON.stringify({ questionId: q1.id, selectedOption: 'INVALID' }),
  });
  assert.equal(badSubmit.status, 400);

  const badBookmark = await req('/api/wrongbook/bookmark', {
    method: 'POST',
    body: JSON.stringify({ questionId: 9999999, bookmarked: true }),
  });
  assert.equal(badBookmark.status, 404);

  const ssrfTest = await req('/api/ai/test', {
    method: 'POST',
    body: JSON.stringify({ baseUrl: 'https://evil.example.com/v1', model: 'gpt-4', useStoredKey: true }),
  });
  assert.equal(ssrfTest.status, 400);

  const missingKeyTest = await req('/api/ai/test', {
    method: 'POST',
    body: JSON.stringify({ baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', useStoredKey: false }),
  });
  assert.equal(missingKeyTest.status, 400);
});
