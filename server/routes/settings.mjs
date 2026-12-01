import { Router } from 'express';
import { db, getAllSettings, maskApiKey, setSettings } from '../db.mjs';
import { importState, runFullImport, runSeedImport, saveParsedPaper } from '../importer.mjs';
import { parseMarkdownPaper, normalizeRichHtml } from '../parser.mjs';
import { unlockAchievement } from '../gamification.mjs';

const router = Router();

function sanitizeSettingsResponse(raw) {
  const apiKey = raw.ai_api_key || '';
  return {
    ...raw,
    ai_api_key: '',
    ai_api_key_masked: maskApiKey(apiKey),
    has_api_key: Boolean(apiKey),
  };
}

function parseSimpleTextQuestions(content, { paperTitle, region, year, module }) {
  const blocks = content.split(/\n(?=\d+[\.\、]\s)/).map((b) => b.trim()).filter(Boolean);
  const questions = [];
  blocks.forEach((block, idx) => {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 5) return;

    const stemLines = [];
    const opts = { A: '', B: '', C: '', D: '' };
    let answer = '';
    let explanation = '';
    let phase = 'stem';

    for (const line of lines) {
      const optMatch = line.match(/^([ABCD])(?:[\.\、]\s*|\s{2,})(.+)$/i);
      const ansMatch = line.match(/^(?:答案|正确答案)[：:]\s*([ABCD])/i);
      const expMatch = line.match(/^(?:解析|官方解析)[：:]\s*(.*)$/i);
      if (ansMatch) {
        answer = ansMatch[1].toUpperCase();
        phase = 'ans';
      } else if (expMatch) {
        explanation = expMatch[1];
        phase = 'exp';
      } else if (optMatch) {
        opts[optMatch[1].toUpperCase()] = optMatch[2];
        phase = 'opt';
      } else if (phase === 'stem') {
        stemLines.push(line.replace(/^\d+[\.\、]\s*/, ''));
      } else if (phase === 'exp') {
        explanation += (explanation ? '\n' : '') + line;
      }
    }

    if (!stemLines.length || !opts.A || !opts.B || !opts.C || !opts.D || !answer) return;
    questions.push({
      qid: `custom_${Date.now()}_${idx + 1}`,
      subType: '自定义导入',
      materialIndex: null,
      orderInModule: idx + 1,
      stemHtml: normalizeRichHtml(stemLines.join('\n')),
      optionA: normalizeRichHtml(opts.A),
      optionB: normalizeRichHtml(opts.B),
      optionC: normalizeRichHtml(opts.C),
      optionD: normalizeRichHtml(opts.D),
      answer,
      officialExplanationHtml: normalizeRichHtml(explanation),
    });
  });

  return {
    paperTitle: paperTitle || `自定义导入试卷 (${new Date().toLocaleDateString('zh-CN')})`,
    region: region || '自定义',
    year: Number(year) || new Date().getFullYear(),
    module: module || '常识判断',
    materials: [],
    questions,
    images: [],
  };
}

router.get('/', (_req, res) => {
  const settings = sanitizeSettingsResponse(getAllSettings());
  const totalQuestions = db.prepare('SELECT COUNT(*) AS cnt FROM questions').get().cnt;
  const totalPapers = db.prepare('SELECT COUNT(*) AS cnt FROM papers').get().cnt;
  res.json({
    settings,
    library: { totalQuestions, totalPapers },
    importState,
  });
});

router.post('/', (req, res) => {
  const allowed = [
    'ai_base_url',
    'ai_model',
    'ai_vision_enabled',
    'gamepad_mode',
    'gamepad_rumble',
    'sound_enabled',
    'font_scale',
    'daily_goal',
    'question_time_warn_sec',
  ];
  const updates = {};
  for (const k of allowed) {
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  }

  if (req.body.clear_api_key === true) {
    updates.ai_api_key = '';
  } else if (typeof req.body.ai_api_key === 'string') {
    const trimmed = req.body.ai_api_key.trim();
    const currentMasked = maskApiKey(getAllSettings().ai_api_key);
    if (trimmed && trimmed !== currentMasked) {
      updates.ai_api_key = trimmed;
    }
  }

  setSettings(updates);
  res.json({ ok: true, settings: sanitizeSettingsResponse(getAllSettings()) });
});

router.post('/import/seed', (_req, res) => {
  if (importState.running) {
    return res.status(409).json({ error: '导入任务正在进行中' });
  }
  runSeedImport().catch(() => {});
  res.json({ ok: true, importState });
});

router.post('/import/full', (_req, res) => {
  if (importState.running) {
    return res.status(409).json({ error: '导入任务正在进行中' });
  }
  runFullImport().catch(() => {});
  res.json({ ok: true, importState });
});

router.post('/import/custom', (req, res) => {
  const { format = 'json', content = '', paperTitle = '', region = '自定义', year = 2026, module = '常识判断' } = req.body;
  const raw = String(content || '').trim();
  if (!raw) {
    return res.status(400).json({ error: '导入内容不能为空' });
  }

  try {
    let importedCount = 0;
    let finalTitle = paperTitle || `自定义试卷 ${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      const parsedJson = JSON.parse(raw);
      const list = Array.isArray(parsedJson) ? parsedJson : parsedJson.questions;
      if (!Array.isArray(list) || list.length === 0) {
        return res.status(400).json({ error: 'JSON 中未找到有效的题目数组' });
      }
      finalTitle = (!Array.isArray(parsedJson) && parsedJson.paperTitle) || finalTitle;
      const defaultMod = (!Array.isArray(parsedJson) && parsedJson.module) || module || '常识判断';
      const paperRegion = (!Array.isArray(parsedJson) && parsedJson.region) || region || '自定义';
      const paperYear = Number((!Array.isArray(parsedJson) && parsedJson.year) || year) || 2026;

      // Group by module so saveParsedPaper keeps module integrity
      const byMod = new Map();
      list.forEach((item, idx) => {
        const mod = item.module || defaultMod;
        if (!byMod.has(mod)) byMod.set(mod, []);
        const ans = String(item.answer || '').trim().toUpperCase();
        if (!item.stem || !item.optionA || !item.optionB || !item.optionC || !item.optionD || !['A', 'B', 'C', 'D'].includes(ans)) {
          return;
        }
        byMod.get(mod).push({
          qid: item.qid || `json_${Date.now()}_${idx + 1}`,
          subType: item.subType || item.sub_type || '',
          materialIndex: null,
          orderInModule: idx + 1,
          stemHtml: normalizeRichHtml(item.stem),
          optionA: normalizeRichHtml(item.optionA),
          optionB: normalizeRichHtml(item.optionB),
          optionC: normalizeRichHtml(item.optionC),
          optionD: normalizeRichHtml(item.optionD),
          answer: ans,
          officialExplanationHtml: normalizeRichHtml(item.explanation || ''),
        });
      });

      for (const [mod, questions] of byMod.entries()) {
        if (!questions.length) continue;
        importedCount += saveParsedPaper({
          paperTitle: finalTitle,
          region: paperRegion,
          year: paperYear,
          module: mod,
          materials: [],
          questions,
          images: [],
        });
      }
    } else {
      let parsed = parseMarkdownPaper(raw, module || '常识判断');
      if (!parsed.questions.length) {
        parsed = parseSimpleTextQuestions(raw, { paperTitle: finalTitle, region, year, module });
      } else if (paperTitle) {
        parsed.paperTitle = paperTitle;
      }
      if (!parsed.questions.length) {
        return res.status(400).json({ error: '未能从文本中解析出有效题目，请检查格式（需包含题干、A/B/C/D选项和答案）' });
      }
      finalTitle = parsed.paperTitle;
      importedCount = saveParsedPaper(parsed);
    }

    if (importedCount === 0) {
      return res.status(400).json({ error: '没有有效题目被导入，请检查必填字段（题干、ABCD选项、答案）' });
    }

    const unlocked = unlockAchievement('custom_import');
    res.json({
      ok: true,
      importedCount,
      paperTitle: finalTitle,
      newlyUnlocked: unlocked ? [unlocked] : [],
    });
  } catch (err) {
    res.status(400).json({ error: `导入失败：${err.message}` });
  }
});

router.get('/import/status', (_req, res) => {
  const totalQuestions = db.prepare('SELECT COUNT(*) AS cnt FROM questions').get().cnt;
  const totalPapers = db.prepare('SELECT COUNT(*) AS cnt FROM papers').get().cnt;
  res.json({ importState, library: { totalQuestions, totalPapers } });
});

export default router;
