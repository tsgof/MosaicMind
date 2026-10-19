// Exercise the actual production bundle without a DOM or runtime code generation.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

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
assert.equal(result.error, undefined);
assert.equal(result.requestId, 7);
assert.equal(result.noteId, 'production-worker-check');
assert.equal(result.localVersion, 3);
assert.equal(result.analysis.ast.children[0].children[0].value, '© 中文');
assert.equal(result.analysis.ast.children[1].position.start.offset, source.indexOf('```js'));
assert.ok(JSON.stringify(result.analysis.tree).includes('hljs-keyword'));
console.log(JSON.stringify({ bundle: bundles[0], passed: true, domAvailable: false, runtimeCodeGeneration: false, requestIdentity: true, entities: true, crlfOffsets: true, highlighting: true }, null, 2));
