// Exercise the actual production bundle without a DOM or runtime code generation.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';

const bundles = fs.readdirSync('dist/assets').filter(name => /^markdownPreview\.worker-.*\.js$/.test(name));
assert.equal(bundles.length, 1, 'Build the frontend first');
const messages = [];
const self = { postMessage: message => messages.push(message) };
const context = vm.createContext({ self, performance }, { codeGeneration: { strings: false, wasm: false } });
vm.runInContext(fs.readFileSync(`dist/assets/${bundles[0]}`, 'utf8'), context, { timeout: 5000 });
const source = '# &copy; 中文\r\n\r\n```js\r\nconst safe = "&";\r\n```\r\n';
self.onmessage({ data: { requestId: 7, noteId: 'production-worker-check', localVersion: 3, source } });
assert.equal(messages.length, 1);
const result = messages[0];
result.analysis = JSON.parse(result.analysisJson);
assert.equal(result.error, undefined);
assert.equal(result.requestId, 7);
assert.equal(result.noteId, 'production-worker-check');
assert.equal(result.localVersion, 3);
assert.equal(result.analysis.ast.children[0].children[0].value, '© 中文');
assert.equal(result.analysis.ast.children[1].position.start.offset, source.indexOf('```js'));
assert.ok(JSON.stringify(result.analysis.tree).includes('hljs-keyword'));
// Compare the actual aliased production Worker with the untouched Node parser.
// Include definitions used before/inside blocks, GFM, lazy containers, unfinished
// syntax and exact CRLF/Unicode offsets. No block boundaries are inferred.
const parser = unified().use(remarkParse).use(remarkGfm);
const richUnit = '长正文 **加粗** ~~删除~~ [先用][later] www.example.com 🧩 e\u0301 \ufeff  ';
const richSuffix = '*未闭合 [link\r\n\r\n[later]: <https://example.com/ref> "标题"\r\n';
const richBytes = Buffer.from(richUnit.repeat(Math.ceil(1048576 / richUnit.length) + 2));
let richEnd = 1048576 - Buffer.byteLength(richSuffix);
while ((richBytes[richEnd] & 0xc0) === 0x80) richEnd--;
let richSource = richBytes.subarray(0, richEnd).toString();
richSource += ' '.repeat(1048576 - Buffer.byteLength(richSource) - Buffer.byteLength(richSuffix)) + richSuffix;
const corpus = [
  '- 条目 **保留**\n  - 子项\n- [ ] 任务\n\n> 引用\n>> 嵌套 *内容*\n\n'.repeat(200),
  '[先用][later]\r\n\r\n> ![图][later]\r\n> lazy 🧩 e\u0301  \r\n\r\n[later]: <https://example.com/a> "标题"\r\n',
  '> one\nlazy\n\n- a\n\n  para\n- b\n\n| 表 | 值 |\n| --- | ---: |\n| **字** | 1 |\n\n~~未完成 * [x][missing]\n\n~~~\nraw\n',
  '[先用][later]\n\n' + '段落 **强调** 和 www.example.com。\n\n'.repeat(2200) + '[later]: https://example.com/last\n',
  '长段落 **加粗** [链接](https://example.com/a_(b)) 🧩 e\u0301 '.repeat(2000) + '**未完成 [link',
  richSource,
];
for (const source of corpus) {
  self.onmessage({ data: { requestId: 8, noteId: 'full-equivalence', localVersion: 4, source } });
  const message = messages.at(-1); assert.equal(message.error, undefined);
  const complete = JSON.parse(message.analysisJson);
  assert.deepEqual(complete.ast, parser.parse(source));
  self.onmessage({ data: { requestId: 9, noteId: 'full-equivalence', localVersion: 4, source, purpose: 'references' } });
  const references = JSON.parse(messages.at(-1).analysisJson);
  assert.deepEqual(references.ast, complete.ast); assert.deepEqual(references.exportTargets, complete.exportTargets);
  const signed = complete.previewKeys.map((key, index) => key ? `${index}:${key}` : '').filter(Boolean);
  assert.ok(signed.length <= 2048); assert.ok(signed.reduce((sum, key) => sum + key.length * 2, 0) <= 4 * 1024 * 1024);
}
console.log(JSON.stringify({ bundle: bundles[0], passed: true, domAvailable: false, runtimeCodeGeneration: false, requestIdentity: true, entities: true, crlfOffsets: true, highlighting: true }, null, 2));
