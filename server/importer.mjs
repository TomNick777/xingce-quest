import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { db, IMAGES_DIR, REPO_DIR } from './db.mjs';
import { parseMarkdownPaper } from './parser.mjs';

const execFileAsync = promisify(execFile);

const MODULE_FOLDERS = [
  { folder: '01-政治理论', module: '政治理论' },
  { folder: '02-常识判断', module: '常识判断' },
  { folder: '03-言语理解与表达', module: '言语理解与表达' },
  { folder: '04-数量关系', module: '数量关系' },
  { folder: '05-判断推理', module: '判断推理' },
  { folder: '06-资料分析', module: '资料分析' },
];

const RAW_BASE = 'https://raw.githubusercontent.com/ERRRC/xingcezhenti/main';
const SEED_FILENAME = '2026年国家公务员录用考试《行测》题（行政执法卷网友回忆版）.md';

export const importState = {
  running: false,
  mode: null,
  progress: 0,
  total: 0,
  message: '空闲',
  lastResult: null,
  error: null,
};

function encodeGitHubPath(relPath) {
  return relPath.split('/').map(encodeURIComponent).join('/');
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'XingceQuest-Importer' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

async function downloadImage(relImgPath) {
  const resolvedBase = path.resolve(IMAGES_DIR);
  const dest = path.resolve(resolvedBase, relImgPath);
  if (!dest.startsWith(resolvedBase + path.sep)) return false;
  if (fs.existsSync(dest)) return true;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const url = `${RAW_BASE}/${encodeGitHubPath(`90-图片/${relImgPath}`)}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'XingceQuest-Importer' } });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    return true;
  } catch {
    return false;
  }
}

const upsertPaper = db.prepare(`
  INSERT INTO papers (title, region, year, question_count)
  VALUES (?, ?, ?, 0)
  ON CONFLICT(title) DO UPDATE SET
    region = excluded.region,
    year = excluded.year
  RETURNING id
`);

const upsertMaterial = db.prepare(`
  INSERT INTO materials (paper_id, module, material_index, content_html)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(paper_id, module, material_index) DO UPDATE SET
    content_html = excluded.content_html
  RETURNING id
`);

const upsertQuestion = db.prepare(`
  INSERT INTO questions (
    qid, paper_id, module, sub_type, material_id, order_in_module,
    stem_html, option_a, option_b, option_c, option_d, answer, official_explanation_html
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(paper_id, module, qid) DO UPDATE SET
    sub_type = excluded.sub_type,
    material_id = excluded.material_id,
    order_in_module = excluded.order_in_module,
    stem_html = excluded.stem_html,
    option_a = excluded.option_a,
    option_b = excluded.option_b,
    option_c = excluded.option_c,
    option_d = excluded.option_d,
    answer = excluded.answer,
    official_explanation_html = excluded.official_explanation_html
`);

const updatePaperCount = db.prepare(`
  UPDATE papers SET question_count = (SELECT COUNT(*) FROM questions WHERE paper_id = papers.id)
  WHERE id = ?
`);

export function saveParsedPaper(parsed) {
  if (!parsed.questions.length) return 0;
  db.exec('BEGIN');
  try {
    const paperRow = upsertPaper.get(parsed.paperTitle, parsed.region, parsed.year);
    const paperId = paperRow.id;

    const matIdMap = new Map();
    for (const m of parsed.materials) {
      const mRow = upsertMaterial.get(paperId, parsed.module, m.materialIndex, m.contentHtml);
      matIdMap.set(m.materialIndex, mRow.id);
    }

    for (const q of parsed.questions) {
      const matId = q.materialIndex ? (matIdMap.get(q.materialIndex) ?? null) : null;
      upsertQuestion.run(
        q.qid,
        paperId,
        parsed.module,
        q.subType,
        matId,
        q.orderInModule,
        q.stemHtml,
        q.optionA,
        q.optionB,
        q.optionC,
        q.optionD,
        q.answer,
        q.officialExplanationHtml
      );
    }

    updatePaperCount.run(paperId);
    db.exec('COMMIT');
    return parsed.questions.length;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export async function runSeedImport() {
  importState.running = true;
  importState.mode = 'seed';
  importState.progress = 0;
  importState.total = MODULE_FOLDERS.length;
  importState.error = null;
  importState.message = '正在拉取 2026 国考精选真题...';

  try {
    let totalQuestions = 0;
    const allImages = new Set();

    for (let i = 0; i < MODULE_FOLDERS.length; i++) {
      const { folder, module } = MODULE_FOLDERS[i];
      importState.message = `正在解析：${module}`;
      const url = `${RAW_BASE}/${encodeGitHubPath(`${folder}/${SEED_FILENAME}`)}`;
      const md = await fetchText(url);
      const parsed = parseMarkdownPaper(md, module);
      const count = saveParsedPaper(parsed);
      totalQuestions += count;
      for (const img of parsed.images) allImages.add(img);
      importState.progress = i + 1;
    }

    importState.message = `正在下载题目与公式图片（共 ${allImages.size} 张）...`;
    const imgArr = [...allImages];
    // Download images in batches of 12
    for (let i = 0; i < imgArr.length; i += 12) {
      await Promise.all(imgArr.slice(i, i + 12).map(downloadImage));
    }

    importState.lastResult = { totalQuestions, imagesCount: imgArr.length };
    importState.message = `精选真题导入完成：共 ${totalQuestions} 题，${imgArr.length} 张图片`;
    return importState.lastResult;
  } catch (err) {
    importState.error = err.message;
    importState.message = `导入失败: ${err.message}`;
    throw err;
  } finally {
    importState.running = false;
  }
}

export async function runFullImport() {
  importState.running = true;
  importState.mode = 'full';
  importState.progress = 0;
  importState.total = 100;
  importState.error = null;
  importState.message = '正在从 GitHub 同步全量真题仓库（约数万题，首次较慢）...';

  try {
    if (fs.existsSync(path.join(REPO_DIR, '.git'))) {
      await execFileAsync('git', ['-C', REPO_DIR, 'pull', '--ff-only'], { maxBuffer: 1024 * 1024 * 10 });
    } else {
      fs.rmSync(REPO_DIR, { recursive: true, force: true });
      await execFileAsync(
        'git',
        ['clone', '--depth', '1', 'https://github.com/ERRRC/xingcezhenti.git', REPO_DIR],
        { maxBuffer: 1024 * 1024 * 10 }
      );
    }

    const files = [];
    for (const { folder, module } of MODULE_FOLDERS) {
      const dirPath = path.join(REPO_DIR, folder);
      if (!fs.existsSync(dirPath)) continue;
      for (const name of fs.readdirSync(dirPath)) {
        if (name.endsWith('.md')) {
          files.push({ filePath: path.join(dirPath, name), module });
        }
      }
    }

    importState.total = files.length;
    let totalQuestions = 0;
    for (let i = 0; i < files.length; i++) {
      const { filePath, module } = files[i];
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = parseMarkdownPaper(raw, module);
      totalQuestions += saveParsedPaper(parsed);
      importState.progress = i + 1;
      if (i % 20 === 0) {
        importState.message = `已解析 ${i + 1} / ${files.length} 份模块试卷（累计 ${totalQuestions} 题）`;
      }
      await new Promise((r) => setImmediate(r));
    }

    importState.lastResult = { filesCount: files.length, totalQuestions };
    importState.message = `全量真题同步完成：${files.length} 份文件，共 ${totalQuestions} 道题`;
    return importState.lastResult;
  } catch (err) {
    importState.error = err.message;
    importState.message = `全量同步失败: ${err.message}`;
    throw err;
  } finally {
    importState.running = false;
  }
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const cmd = process.argv[2] || 'seed';
  if (cmd === 'full') {
    runFullImport()
      .then((res) => {
        console.log('Full import done:', res);
        process.exit(0);
      })
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else {
    runSeedImport()
      .then((res) => {
        console.log('Seed import done:', res);
        process.exit(0);
      })
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  }
}
