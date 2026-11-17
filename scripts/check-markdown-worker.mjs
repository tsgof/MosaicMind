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
const context = vm.createContext({ self, performance, TextEncoder, TextDecoder }, { codeGeneration: { strings: false, wasm: false } });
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
// Test the shipped parser/transport too: Vitest does not exercise the bundled
// Worker. A label claiming two spaces is never itself a hard-break marker.
for (const eol of ['\n', '\r\n']) {
  for (const [suffix, expectedBreaks] of [['', 0], ['  ', 1], ['\\', 1]]) {
    const source = '硬换行测试（行尾两个空格）：' + suffix + eol + '本行应按实际源码渲染。';
    self.onmessage({ data: { requestId: 10, noteId: 'hard-break-check', localVersion: 1, source } });
    const message = messages.at(-1);
    assert.equal(message.error, undefined);
    const analysis = JSON.parse(message.analysisJson);
    const paragraph = analysis.ast.children[0];
    assert.equal(paragraph.type, 'paragraph');
    const breaks = paragraph.children.filter(node => node.type === 'break');
    assert.equal(breaks.length, expectedBreaks, JSON.stringify({ eol, suffix }));
    if (expectedBreaks) assert.equal(source.slice(breaks[0].position.start.offset, breaks[0].position.end.offset), suffix + eol);
    assert.equal(analysis.tree.children[0].children.filter(node => node.type === 'element' && node.tagName === 'br').length, expectedBreaks);
  }
}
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
const cherrySource = '!!blue [链接](https://example.com)!!\r\n\r\n:::center\r\n\r\nH^^2^^O x^2^ ==高亮==\r\n\r\n:::\r\n';
self.onmessage({ data: { requestId: 11, noteId: 'cherry-extensions', localVersion: 1, source: cherrySource } });
assert.equal(messages.at(-1).error, undefined);
const cherry = JSON.parse(messages.at(-1).analysisJson);
const cherryJson = JSON.stringify(cherry.tree);
for (const marker of ['dataCherryColor', 'dataCherryAlign', '"tagName":"sup"', '"tagName":"sub"', '"tagName":"mark"']) assert.ok(cherryJson.includes(marker), marker);
assert.equal(cherry.exportTargets.targets.length, 1);
assert.equal(cherrySource.slice(cherry.exportTargets.targets[0].start, cherry.exportTargets.targets[0].end), 'https://example.com');
self.onmessage({ data: { requestId: 12, noteId: 'cherry-extensions', localVersion: 1, source: cherrySource, purpose: 'references' } });
const cherryReferences = JSON.parse(messages.at(-1).analysisJson);
assert.deepEqual(cherryReferences.ast, cherry.ast); assert.deepEqual(cherryReferences.exportTargets, cherry.exportTargets);
const tocSource = '[toc]\r\n\r\n# 重复\r\n\r\n## 子节\r\n\r\n# 重复\r\n';
self.onmessage({ data: { requestId: 13, noteId: 'cherry-toc', localVersion: 1, source: tocSource } });
assert.equal(messages.at(-1).error, undefined);
const toc = JSON.parse(messages.at(-1).analysisJson);
const tocNodes = [];
const visitToc = node => { if (node.type === 'element') tocNodes.push(node); for (const child of node.children ?? []) visitToc(child); };
visitToc(toc.tree);
assert.equal(tocNodes.filter(node => node.tagName === 'nav').length, 1);
const links = tocNodes.filter(node => node.tagName === 'a');
assert.equal(links.length, 3);
for (const link of links) assert.ok(tocNodes.some(node => node.properties.id === link.properties.href.slice(1)));
assert.equal(new Set(links.map(link => link.properties.href)).size, 3);
console.log(JSON.stringify({ bundle: bundles[0], passed: true, domAvailable: false, runtimeCodeGeneration: false, requestIdentity: true, entities: true, crlfOffsets: true, highlighting: true, cherryExtensions: true, automaticToc: true }, null, 2));
