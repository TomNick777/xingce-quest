import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter, rewriteImages, parseMarkdownPaper } from '../server/parser.mjs';

test('parseFrontmatter extracts metadata and strips header', () => {
  const raw = `---
title: "2026年国考行政执法卷"
region: "国家"
year: 2026
---
正文内容`;
  const { meta, body } = parseFrontmatter(raw);
  assert.equal(meta.title, '2026年国考行政执法卷');
  assert.equal(meta.region, '国家');
  assert.equal(meta.year, '2026');
  assert.equal(body.trim(), '正文内容');
});

test('rewriteImages rewrites markdown and HTML image paths to /api/images/', () => {
  const imgs = new Set();
  const text = '题干 ![图1](../90-图片/题目图/a.png) 和 <img src="../90-图片/公式图/b.png" flag="tex">';
  const out = rewriteImages(text, imgs);
  assert.ok(out.includes('/api/images/%E9%A2%98%E7%9B%AE%E5%9B%BE/a.png'));
  assert.ok(out.includes('/api/images/%E5%85%AC%E5%BC%8F%E5%9B%BE/b.png'));
  assert.equal(imgs.size, 2);
});

test('parseMarkdownPaper parses standard ERRRC question blocks', () => {
  const md = `---
试卷: "测试真题卷"
地区: "浙江"
年份: 2025
---
## 第 1 题　<sub>qid 1001 · 逻辑判断</sub>
下列哪项最能加强上述论证？
- **A**. 选项甲
- **B**. 选项乙
- **C**. 选项丙
- **D**. 选项丁

**答案**：B

**官方解析**
因为乙直接建立了因果联系。
---`;

  const parsed = parseMarkdownPaper(md, '判断推理');
  assert.equal(parsed.paperTitle, '测试真题卷');
  assert.equal(parsed.region, '浙江');
  assert.equal(parsed.year, 2025);
  assert.equal(parsed.questions.length, 1);
  assert.equal(parsed.questions[0].qid, '1001');
  assert.equal(parsed.questions[0].subType, '逻辑判断');
  assert.equal(parsed.questions[0].answer, 'B');
  assert.ok(parsed.questions[0].officialExplanationHtml.includes('因果联系'));
});
