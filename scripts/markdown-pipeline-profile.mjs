// Full-document synthetic profiling. No application database is opened.
import fs from 'node:fs';
import path from 'node:path';
import inspector from 'node:inspector';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { markdownVisitor } from '../tooling/markdownVisitor.ts';
const out = process.argv[2];
if (!out || fs.existsSync(out)) throw Error('Fresh output directory required');
fs.mkdirSync(out, { recursive: true });
// Inline the parser dependency graph: native SSR externalization otherwise
// bypasses nested aliases and accidentally profiles the upstream utility.
await build({ configFile: false, plugins: process.argv.includes('--debug-names') ? [] : [markdownVisitor()],
  resolve: { alias: {
    'decode-named-character-reference': fileURLToPath(import.meta.resolve('decode-named-character-reference')),
    ...(!process.argv.includes('--upstream') ? { 'micromark-util-edit-map': fileURLToPath(new URL('../src/services/micromarkEditMap.ts', import.meta.url)) } : {}),
    ...(!process.argv.includes('--upstream') ? { 'micromark-util-chunked': fileURLToPath(new URL('../src/services/micromarkChunked.ts', import.meta.url)) } : {}),
  } }, build: { ssr: true, outDir: path.resolve(out, 'bundle'), rolldownOptions: { input: 'src/services/markdownPipeline.ts', output: { format: 'es' } } }, ssr: { noExternal: true } });
const session = new inspector.Session(); session.connect();
const post = (method, params = {}) => new Promise((resolve, reject) => session.post(method, params, (error, result) => error ? reject(error) : resolve(result)));
try {
  const { analyzeMarkdown } = await import(new URL(`../${out.replaceAll('\\', '/')}/bundle/markdownPipeline.js`, import.meta.url));
  const rows = [];
  const shapes = process.argv.includes('--extended') ? {
    headings: '# 标题\n\n短段落。\n\n## 下节\n\n短。\n\n',
    longSyntax: '超长正文 🧩 e\u0301 **加粗** 与 *强调* ~~删除~~ 和 `代码`。 ',
    longLink: '超长链接正文 [文字](https://example.com/a_(b)) 与 www.example.com 和 中文 🧩 e\u0301。 ',
    longIncomplete: '超长未完成正文 🧩 e\u0301 中文 English '.repeat(200) + '**未闭合 [链接](https://example.com/',
  } : { mixed: '中文与 English 🧩 e\u0301 **加粗** 和 *斜体*。  \n\n', listQuote: '- 条目 **保留**\n  - 子项\n- [ ] 任务\n\n> 引用\n>> 嵌套 *内容*\n\n', paragraph: '超长段落中文 English 🧩 e\u0301 ' };
  for (const [shape, unit] of Object.entries(shapes)) {
    for (const size of (process.argv.includes('--extended') ? [1_048_576] : [100_000, 1_048_576])) {
      let source = unit.repeat(Math.ceil(size / unit.length) + 2);
      if (size === 100_000) source = [...source].slice(0, size).join('');
      else { const bytes = Buffer.from(source); let end = size; while ((bytes[end] & 0xc0) === 0x80) end--; source = bytes.subarray(0, end).toString(); source += ' '.repeat(size - Buffer.byteLength(source)); }
      await post('Profiler.enable'); await post('Profiler.start');
      const analysis = analyzeMarkdown(source);
      const { profile } = await post('Profiler.stop'); await post('Profiler.disable');
      fs.writeFileSync(path.join(out, `${shape}-${size}.cpuprofile`), JSON.stringify(profile));
      const start = performance.now(); structuredClone(analysis); const cloneMs = performance.now() - start;
      const encodedAt = performance.now(), json = JSON.stringify(analysis), encodedMs = performance.now() - encodedAt;
      const decodedAt = performance.now(); JSON.parse(json); const decodedMs = performance.now() - decodedAt;
      const references = analyzeMarkdown(source, 'references');
      rows.push({ shape, size, fixture: { codePoints: [...source].length, utf16: source.length, utf8: Buffer.byteLength(source) }, timings: analysis.timings, cloneMs, encodedMs, decodedMs, wireBytes: Buffer.byteLength(json), references: references.timings, nodes: analysis.ast.children.length, heap: process.memoryUsage() });
      fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(rows, null, 2)); console.log(rows.at(-1));
    }
  }
} finally { session.disconnect(); }
