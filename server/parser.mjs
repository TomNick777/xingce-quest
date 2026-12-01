/**
 * Parser for ERRRC/xingcezhenti Markdown files.
 */

export function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const meta = {};
  let body = raw;
  if (match) {
    body = raw.slice(match[0].length);
    const lines = match[1].split(/\r?\n/);
    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      meta[key] = val;
    }
  }
  return { meta, body };
}

/**
 * Rewrite ../90-图片/... to /api/images/... and collect relative image paths.
 */
export function rewriteImages(text, imageSet) {
  if (!text) return '';
  let out = text;

  // Match Markdown images: ![alt](../90-图片/...)
  out = out.replace(/!\[([^\]]*)\]\(\.\.\/90-图片\/([^)]+)\)/g, (_m, alt, relPath) => {
    const cleanRel = relPath.trim();
    if (imageSet) imageSet.add(cleanRel);
    const encoded = cleanRel.split('/').map(encodeURIComponent).join('/');
    return `<img alt="${escapeHtml(alt)}" src="/api/images/${encoded}" />`;
  });

  // Match HTML src="../90-图片/..."
  out = out.replace(/src=["']\.\.\/90-图片\/([^"']+)["']/g, (_m, relPath) => {
    const cleanRel = relPath.trim();
    if (imageSet) imageSet.add(cleanRel);
    const encoded = cleanRel.split('/').map(encodeURIComponent).join('/');
    return `src="/api/images/${encoded}"`;
  });

  return out;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Convert plain text lines to paragraphs while preserving existing HTML blocks/tags.
 */
export function normalizeRichHtml(rawText, imageSet) {
  if (!rawText) return '';
  const withImgs = rewriteImages(rawText.trim(), imageSet);
  const lines = withImgs.split(/\r?\n/);
  const blocks = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('<p') || t.startsWith('<div') || t.startsWith('<table') || t.startsWith('<ul') || t.startsWith('<ol')) {
      blocks.push(t);
    } else {
      blocks.push(`<p>${t}</p>`);
    }
  }
  return blocks.join('\n');
}

function parseQuestionBlock(blockText, orderFallback, materialIndex, imageSet) {
  // Header: ## 第 1 题　<sub>qid 19526291 · 逻辑填空</sub>
  // or ### 第 1 题　<sub>qid 19526278 · 逻辑判断</sub>
  const headerMatch = blockText.match(/^#{2,3}\s+第\s*(\d+)\s*题[^\n]*?(?:<sub>\s*qid\s+(\S+?)(?:\s*·\s*([^<]+))?\s*<\/sub>)?\r?\n([\s\S]*)$/);
  if (!headerMatch) return null;

  const order = parseInt(headerMatch[1], 10) || orderFallback;
  const qid = headerMatch[2] ? headerMatch[2].trim() : `auto_${orderFallback}`;
  const subType = headerMatch[3] ? headerMatch[3].trim() : '';
  let rest = headerMatch[4].trim();

  // Strip trailing horizontal rule ---
  rest = rest.replace(/\r?\n---\s*$/, '').trim();

  // Split out **官方解析**
  let officialExplanation = '';
  const expIdx = rest.indexOf('**官方解析**');
  if (expIdx !== -1) {
    officialExplanation = rest.slice(expIdx + '**官方解析**'.length).trim();
    rest = rest.slice(0, expIdx).trim();
  }

  // Extract **答案**：X
  let answer = '';
  const ansMatch = rest.match(/\*\*答案\*\*[：:]\s*([A-D])/i);
  if (ansMatch) {
    answer = ansMatch[1].toUpperCase();
    rest = rest.slice(0, ansMatch.index).trim();
  }

  // Parse options - **A**. ... - **B**. ... - **C**. ... - **D**. ...
  const optRegex = /^-\s+\*\*([A-D])\*\*\.\s*(.*)$/gm;
  const matches = [...rest.matchAll(optRegex)];
  if (matches.length < 4) {
    // Fallback if formatting slightly differs
    return null;
  }

  const stemRaw = rest.slice(0, matches[0].index).trim();
  const options = { A: '', B: '', C: '', D: '' };

  for (let i = 0; i < matches.length; i++) {
    const letter = matches[i][1].toUpperCase();
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : rest.length;
    const extra = rest.slice(start, end).trim();
    const rawContent = (matches[i][2] + (extra ? '\n' + extra : '')).trim();
    const hasCheck = matches[i][0].includes('✅') || rawContent.includes('✅');
    // Remove ✅ marker
    const content = rawContent.replace(/[\u3000\s]*✅\s*$/g, '').trim();
    options[letter] = rewriteImages(content, imageSet);
    if (!answer && hasCheck) {
      answer = letter;
    }
  }

  if (!answer || !['A', 'B', 'C', 'D'].includes(answer)) {
    return null;
  }

  return {
    qid,
    orderInModule: order,
    subType,
    materialIndex,
    stemHtml: normalizeRichHtml(stemRaw, imageSet),
    optionA: options.A,
    optionB: options.B,
    optionC: options.C,
    optionD: options.D,
    answer,
    officialExplanationHtml: normalizeRichHtml(officialExplanation, imageSet),
  };
}

/**
 * Parse a full ERRRC/xingcezhenti Markdown file.
 * Returns { paperTitle, region, year, module, materials: [...], questions: [...], images: Set<string> }
 */
export function parseMarkdownPaper(rawContent, fallbackModule = '') {
  const { meta, body } = parseFrontmatter(rawContent);
  const paperTitle = meta['试卷'] || '未命名真题卷';
  const region = meta['地区'] || '其他';
  const year = parseInt(meta['年份'], 10) || 2026;
  const moduleName = meta['模块'] || fallbackModule || '常识判断';

  const imageSet = new Set();
  const materials = [];
  const questions = [];

  // Split top-level ## sections (either "## 材料 N" or "## 第 N 题")
  const sectionRegex = /^##\s+(材料\s*\d+|第\s*\d+\s*题[^\r\n]*)/gm;
  const sectionMatches = [...body.matchAll(sectionRegex)];

  for (let i = 0; i < sectionMatches.length; i++) {
    const start = sectionMatches[i].index;
    const end = i + 1 < sectionMatches.length ? sectionMatches[i + 1].index : body.length;
    const sectionText = body.slice(start, end).trim();
    const headerLine = sectionMatches[i][1];

    if (headerLine.startsWith('材料')) {
      const matIdxMatch = headerLine.match(/材料\s*(\d+)/);
      const materialIndex = matIdxMatch ? parseInt(matIdxMatch[1], 10) : i + 1;

      // Find sub-questions ### 第 N 题 inside this material section
      const subQRegex = /^###\s+第\s*\d+\s*题[^\r\n]*/gm;
      const subMatches = [...sectionText.matchAll(subQRegex)];

      const firstSubStart = subMatches.length > 0 ? subMatches[0].index : sectionText.length;
      const matBodyStart = sectionText.indexOf('\n');
      const matRaw = matBodyStart !== -1 ? sectionText.slice(matBodyStart + 1, firstSubStart).trim() : '';

      materials.push({
        materialIndex,
        contentHtml: normalizeRichHtml(matRaw, imageSet),
      });

      for (let j = 0; j < subMatches.length; j++) {
        const qStart = subMatches[j].index;
        const qEnd = j + 1 < subMatches.length ? subMatches[j + 1].index : sectionText.length;
        const qBlock = sectionText.slice(qStart, qEnd).trim();
        const parsedQ = parseQuestionBlock(qBlock, questions.length + 1, materialIndex, imageSet);
        if (parsedQ) questions.push(parsedQ);
      }
    } else {
      const parsedQ = parseQuestionBlock(sectionText, questions.length + 1, null, imageSet);
      if (parsedQ) questions.push(parsedQ);
    }
  }

  return {
    paperTitle,
    region,
    year,
    module: moduleName,
    materials,
    questions,
    images: imageSet,
  };
}
