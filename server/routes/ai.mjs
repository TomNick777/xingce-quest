import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, getAllSettings, IMAGES_DIR, REPO_DIR } from '../db.mjs';
import { unlockAchievement } from '../gamification.mjs';

const router = Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<img[^>]*src="([^"]+)"[^>]*>/gi, '[图片]')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getAiConfig() {
  const s = getAllSettings();
  return {
    baseUrl: (s.ai_base_url || 'https://api.deepseek.com/v1').replace(/\/+$/, ''),
    apiKey: s.ai_api_key || '',
    model: s.ai_model || 'deepseek-chat',
    visionEnabled: s.ai_vision_enabled === 'true',
  };
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

function extractQuestionImages(q) {
  const htmlParts = [q.material_html, q.stem_html, q.option_a, q.option_b, q.option_c, q.option_d].filter(Boolean);
  const relSet = new Set();
  const re = /\/api\/images\/([^"'\s>]+)/g;

  for (const html of htmlParts) {
    let m;
    while ((m = re.exec(html)) !== null) {
      let rel = '';
      try {
        rel = decodeURIComponent(m[1]);
      } catch {
        continue;
      }
      if (!rel || rel.includes('..')) continue;
      if (rel.includes('公式图') || m[1].includes('%E5%85%AC%E5%BC%8F%E5%9B%BE')) continue;
      relSet.add(rel);
      if (relSet.size >= 6) break;
    }
    if (relSet.size >= 6) break;
  }

  const dataUrls = [];
  for (const rel of relSet) {
    const localImg = path.join(IMAGES_DIR, rel);
    const repoImg = path.join(REPO_DIR, '90-图片', rel);
    const target = fs.existsSync(localImg) ? localImg : fs.existsSync(repoImg) ? repoImg : null;
    if (!target) continue;
    try {
      const stat = fs.statSync(target);
      if (stat.size > 4 * 1024 * 1024) continue;
      const b64 = fs.readFileSync(target).toString('base64');
      dataUrls.push(`data:${getMimeType(target)};base64,${b64}`);
    } catch {
      // ignore unreadable image
    }
  }
  return dataUrls;
}

function buildMultimodalContent(text, imageUrls) {
  if (!imageUrls || imageUrls.length === 0) return text;
  return [
    { type: 'text', text },
    ...imageUrls.map((url) => ({ type: 'image_url', image_url: { url } })),
  ];
}

async function streamOpenAICompatible({ baseUrl, apiKey, model, messages, req, res, onComplete }) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on('close', onClose);

  let fullText = '';
  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        temperature: 0.4,
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: `AI 接口错误 (${upstream.status}): ${errText.slice(0, 300)}` })}\n\n`);
        res.end();
      }
      return;
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullText += delta;
            if (!res.writableEnded) {
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          }
        } catch {
          // ignore malformed chunks
        }
      }
    }

    const extra = onComplete ? await onComplete(fullText) : undefined;
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ done: true, fullText, ...(extra || {}) })}\n\n`);
      res.end();
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      res.end();
    }
  } finally {
    req.off('close', onClose);
  }
}

// Get cached AI analysis & chat history for a question
router.get('/question/:id', (req, res) => {
  const qid = Number(req.params.id);
  const cached = db.prepare('SELECT * FROM ai_cache WHERE question_id = ?').get(qid);
  const chats = db.prepare('SELECT id, role, content, created_at FROM ai_chats WHERE question_id = ? ORDER BY id ASC').all(qid);
  res.json({ cached: cached || null, chats });
});

// Stream single-question deep analysis
router.post('/analyze', asyncHandler(async (req, res) => {
  const { questionId, selectedOption = '', force = false } = req.body || {};
  const qid = Number(questionId);
  const q = db.prepare(`
    SELECT q.*, p.title AS paper_title, m.content_html AS material_html
    FROM questions q
    JOIN papers p ON q.paper_id = p.id
    LEFT JOIN materials m ON q.material_id = m.id
    WHERE q.id = ?
  `).get(qid);

  if (!q) return res.status(404).json({ error: '题目不存在' });

  if (!force) {
    const cached = db.prepare('SELECT * FROM ai_cache WHERE question_id = ?').get(qid);
    if (cached) {
      const unlocked = unlockAchievement('ai_scholar');
      return res.json({ cached: true, analysisMd: cached.analysis_md, model: cached.model, newlyUnlocked: unlocked ? [unlocked] : [] });
    }
  }

  const cfg = getAiConfig();
  if (!cfg.apiKey && !cfg.baseUrl.includes('localhost') && !cfg.baseUrl.includes('127.0.0.1')) {
    return res.status(400).json({ error: '请先在设置页配置 AI API Key（或使用本地 Ollama）' });
  }

  const prompt = [
    `你是一位经验丰富的中国公务员考试（行测）金牌名师。请对以下真题进行深度拆解，要求逻辑清晰、直击考点、给出可落地的考场秒杀技巧。`,
    `\n【试卷来源】${q.paper_title} · ${q.module}${q.sub_type ? ` (${q.sub_type})` : ''}`,
    q.material_html ? `\n【给定材料】\n${stripHtml(q.material_html)}` : '',
    `\n【题干】\n${stripHtml(q.stem_html)}`,
    `\n【选项】\nA. ${stripHtml(q.option_a)}\nB. ${stripHtml(q.option_b)}\nC. ${stripHtml(q.option_c)}\nD. ${stripHtml(q.option_d)}`,
    `\n【正确答案】${q.answer}${selectedOption ? `（考生作答：${selectedOption}）` : ''}`,
    q.official_explanation_html ? `\n【参考官方解析】\n${stripHtml(q.official_explanation_html)}` : '',
    `\n请按以下结构输出 Markdown：\n1. **核心考点与题型定位**\n2. **逐项拆解与干扰项排错**（重点分析为什么选 ${q.answer}，其余三项错在哪里）\n3. **考场秒杀 / 提速技巧**（30秒内如何快速锁定答案）`,
  ].filter(Boolean).join('\n');

  const images = cfg.visionEnabled ? extractQuestionImages(q) : [];
  const userContent = buildMultimodalContent(prompt, images);

  await streamOpenAICompatible({
    ...cfg,
    messages: [{ role: 'user', content: userContent }],
    req,
    res,
    onComplete: (fullText) => {
      let unlocked = null;
      if (fullText.trim()) {
        db.prepare(`
          INSERT INTO ai_cache (question_id, analysis_md, model, created_at)
          VALUES (?, ?, ?, datetime('now'))
          ON CONFLICT(question_id) DO UPDATE SET
            analysis_md = excluded.analysis_md,
            model = excluded.model,
            created_at = datetime('now')
        `).run(qid, fullText, cfg.model);
        unlocked = unlockAchievement('ai_scholar');
      }
      return { newlyUnlocked: unlocked ? [unlocked] : [] };
    },
  });
}));

// Follow-up multi-turn chat on a specific question
router.post('/chat', asyncHandler(async (req, res) => {
  const { questionId, message } = req.body || {};
  const qid = Number(questionId);
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: '请输入追问内容' });
  }

  const q = db.prepare(`
    SELECT q.*, m.content_html AS material_html
    FROM questions q
    LEFT JOIN materials m ON q.material_id = m.id
    WHERE q.id = ?
  `).get(qid);
  if (!q) return res.status(404).json({ error: '题目不存在' });

  const cfg = getAiConfig();
  if (!cfg.apiKey && !cfg.baseUrl.includes('localhost') && !cfg.baseUrl.includes('127.0.0.1')) {
    return res.status(400).json({ error: '请先在设置页配置 AI API Key' });
  }

  const userMsg = String(message).trim();
  const priorHistory = db.prepare('SELECT role, content FROM ai_chats WHERE question_id = ? ORDER BY id ASC').all(qid);
  const cached = db.prepare('SELECT analysis_md FROM ai_cache WHERE question_id = ?').get(qid);

  const systemPrompt = [
    `你是公务员行测辅导名师，正在回答考生关于这道题的追问。回答要简明扼要、切中要害。`,
    q.material_html ? `材料：${stripHtml(q.material_html)}` : '',
    `题干：${stripHtml(q.stem_html)}`,
    `选项：A.${stripHtml(q.option_a)} B.${stripHtml(q.option_b)} C.${stripHtml(q.option_c)} D.${stripHtml(q.option_d)}`,
    `正确答案：${q.answer}`,
    cached ? `此前深度解析：\n${cached.analysis_md}` : '',
  ].filter(Boolean).join('\n');

  const recentHistory = [...priorHistory, { role: 'user', content: userMsg }]
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content }));
  if (cfg.visionEnabled && recentHistory.length > 0) {
    const images = extractQuestionImages(q);
    if (images.length > 0) {
      const lastIdx = recentHistory.length - 1;
      recentHistory[lastIdx] = {
        role: recentHistory[lastIdx].role,
        content: buildMultimodalContent(recentHistory[lastIdx].content, images),
      };
    }
  }

  const messages = [{ role: 'system', content: systemPrompt }, ...recentHistory];

  await streamOpenAICompatible({
    ...cfg,
    messages,
    req,
    res,
    onComplete: (fullText) => {
      if (fullText.trim()) {
        db.prepare('INSERT INTO ai_chats (question_id, role, content) VALUES (?, ?, ?)').run(qid, 'user', userMsg);
        db.prepare('INSERT INTO ai_chats (question_id, role, content) VALUES (?, ?, ?)').run(qid, 'assistant', fullText);
      }
    },
  });
}));

// Clear chat history for a question
router.delete('/chat/:id', (req, res) => {
  db.prepare('DELETE FROM ai_chats WHERE question_id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Stream overall learning diagnosis report & persist to ai_diagnoses
router.post('/diagnose', asyncHandler(async (req, res) => {
  const cfg = getAiConfig();
  if (!cfg.apiKey && !cfg.baseUrl.includes('localhost') && !cfg.baseUrl.includes('127.0.0.1')) {
    return res.status(400).json({ error: '请先在设置页配置 AI API Key' });
  }

  const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get();
  const moduleStats = db.prepare(`
    SELECT q.module, COUNT(a.id) AS total, SUM(a.is_correct) AS correct, ROUND(AVG(a.duration_ms)/1000.0, 1) AS avg_sec
    FROM attempts a JOIN questions q ON a.question_id = q.id
    GROUP BY q.module
  `).all();
  const weakSubTypes = db.prepare(`
    SELECT q.module, q.sub_type, COUNT(a.id) AS total, SUM(a.is_correct) AS correct
    FROM attempts a JOIN questions q ON a.question_id = q.id
    WHERE q.sub_type != ''
    GROUP BY q.module, q.sub_type
    ORDER BY (1.0 * SUM(a.is_correct) / COUNT(a.id)) ASC
    LIMIT 10
  `).all();

  const snapshot = { profile, moduleStats, weakSubTypes };
  const prompt = `你是一位公务员考试资深教研规划师。请根据以下考生的行测刷题数据，生成一份专业、有针对性的【学情诊断与提分作战方案】（Markdown 格式）：
- 累计作答：${profile.total_answered} 题，正确 ${profile.total_correct} 题（总正确率 ${profile.total_answered ? Math.round((profile.total_correct / profile.total_answered) * 100) : 0}%），最高连击 ${profile.max_combo}，完成模考 ${profile.mock_exams_completed} 次。
- 六大模块表现：${JSON.stringify(moduleStats)}
- 薄弱子题型 Top 10：${JSON.stringify(weakSubTypes)}

请输出：
1. **总体实力画像与短板定位**
2. **各模块提分优先级与时间分配建议**（结合行测 120 分钟实战节奏）
3. **未来 7 天专项刷题与错题复盘行动清单**`;

  await streamOpenAICompatible({
    ...cfg,
    messages: [{ role: 'user', content: prompt }],
    req,
    res,
    onComplete: (fullText) => {
      if (fullText.trim()) {
        db.prepare(`
          INSERT INTO ai_diagnoses (report_md, model, stats_snapshot_json)
          VALUES (?, ?, ?)
        `).run(fullText, cfg.model, JSON.stringify(snapshot));
      }
    },
  });
}));

// List saved diagnoses
router.get('/diagnoses', (_req, res) => {
  const rows = db.prepare("SELECT id, report_md, model, datetime(created_at, 'localtime') AS created_at FROM ai_diagnoses ORDER BY id DESC LIMIT 20").all();
  res.json({ diagnoses: rows });
});

// Delete a saved diagnosis
router.delete('/diagnoses/:id', (req, res) => {
  db.prepare('DELETE FROM ai_diagnoses WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Test AI connection
router.post('/test', asyncHandler(async (req, res) => {
  const { baseUrl, apiKey, model, useStoredKey = false } = req.body || {};
  const cleanUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(cleanUrl)) {
    return res.status(400).json({ ok: false, error: '请输入有效的 http:// 或 https:// API Base URL' });
  }

  let resolvedKey = String(apiKey || '').trim();
  if (!resolvedKey && useStoredKey) {
    const stored = getAllSettings();
    const storedClean = String(stored.ai_base_url || '').trim().replace(/\/+$/, '');
    let sameOrigin = false;
    try {
      sameOrigin = new URL(cleanUrl).origin === new URL(storedClean).origin;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) {
      return res.status(400).json({ ok: false, error: '修改 API Base URL 后请重新输入 API Key 再测试' });
    }
    resolvedKey = stored.ai_api_key || '';
  }

  const isLocal = cleanUrl.includes('localhost') || cleanUrl.includes('127.0.0.1');
  if (!resolvedKey && !isLocal) {
    return res.status(400).json({ ok: false, error: '请先输入或配置 AI API Key（本地 Ollama 除外）' });
  }

  const headers = { 'Content-Type': 'application/json' };
  if (resolvedKey) headers['Authorization'] = `Bearer ${resolvedKey}`;

  try {
    const r = await fetch(`${cleanUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: '请回复：连接成功' }],
        max_tokens: 20,
      }),
    });
    if (!r.ok) {
      const txt = await r.text();
      return res.status(400).json({ ok: false, error: `HTTP ${r.status}: ${txt.slice(0, 200)}` });
    }
    const data = await r.json();
    const reply = data.choices?.[0]?.message?.content || 'OK';
    res.json({ ok: true, reply });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
}));

export default router;
