import fs from 'node:fs';
import path from 'node:path';
import inspector from 'node:inspector';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { TreeFragment } from '@lezer/common';
import { withBoundedLinkScans } from '../tooling/lezerLinks.ts';
import { markdownPlainRuns } from '../src/editor/markdownPlainRuns.ts';

const out = process.argv[2];
if (!out || fs.existsSync(out)) throw Error('Fresh output directory required');
fs.mkdirSync(out, { recursive: true });
const originalFile = import.meta.resolve('@lezer/markdown');
const original = await import(originalFile);
const patchedFile = path.resolve(out, 'lezer-patched.mjs');
fs.writeFileSync(patchedFile, withBoundedLinkScans(fs.readFileSync(new URL(originalFile), 'utf8')));
const patched = await import(pathToFileURL(patchedFile));
const parsers = [original, patched].map(m => m.parser.configure([m.GFM, m.Subscript, m.Superscript, m.Emoji, markdownPlainRuns]));
const nodes = tree => { const a = []; tree.iterate({ enter: n => a.push([n.name, n.from, n.to]) }); return a; };
const compare = source => {
  const trees = parsers.map(p => p.parse(source));
  if (!isDeepStrictEqual(nodes(trees[0]), nodes(trees[1]))) throw Error('Non-equivalent tree: ' + source.slice(0, 200));
  return trees;
};
const atoms = ['[x](a)', '![i][ref]', '[a [b](c) d](e)', '[unclosed', '](x)', '\\[escaped]', '`[code](x)`', 'www.example.com', 'https://a.com/a_(b)', '**a *b* c**', '~~del~~', '🧩e\u0301\ufeff', '\r\n', '\\', '*', '[', ']', '![', ' ', '_', '\n\n[ref]: /a "title"\n', '|a|b|\n|-|-|\n|x|y|\n', '~~~\ncode\n~~~\n', '^super^ ~sub~ :smile:'];
let seed = 2347982;
const random = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
let checks = 0;
for (let i = 0; i < 1500; i++) {
  const source = Array.from({ length: 10 + random(80) }, () => atoms[random(atoms.length)]).join('');
  let trees = compare(source); checks++;
  const at = random(source.length + 1), insert = atoms[random(atoms.length)], next = source.slice(0, at) + insert + source.slice(at);
  trees = parsers.map((p, i) => p.parse(next, TreeFragment.applyChanges(TreeFragment.addTree(trees[i]), [{ fromA: at, toA: at, fromB: at, toB: at + insert.length }])));
  if (!isDeepStrictEqual(nodes(trees[0]), nodes(trees[1])) || !isDeepStrictEqual(nodes(trees[1]), nodes(parsers[0].parse(next)))) throw Error('Incremental mismatch');
  checks++;
}
const session = new inspector.Session(); session.connect();
const post = (method, params = {}) => new Promise((resolve, reject) => session.post(method, params, (e, r) => e ? reject(e) : resolve(r)));
const rows = [], invalidation = [];
for (const [shape, unit] of Object.entries({ longLink: '超长链接正文 [文字](https://example.com/a_(b)) 与 www.example.com 和 中文 🧩 e\u0301。 ', longSyntax: '超长正文 🧩 e\u0301 **加粗** 与 *强调* ~~删除~~ 和 `代码`。 ', longIncomplete: '超长未完成正文 🧩 e\u0301 中文 English '.repeat(200) + '**未闭合 [链接](https://example.com/' })) {
  const bytes = Buffer.from(unit.repeat(Math.ceil(1048576 / unit.length) + 2)); let end = 1048576;
  while ((bytes[end] & 0xc0) === 0x80) end--;
  const source = bytes.subarray(0, end).toString() + ' '.repeat(1048576 - end);
  const trees = compare(source); checks++;
  for (let i = 0; i < 2; i++) {
    await post('Profiler.enable'); await post('Profiler.start');
    const start = performance.now(), tree = parsers[i].parse(source); const ms = performance.now() - start;
    const { profile } = await post('Profiler.stop'); await post('Profiler.disable');
    fs.writeFileSync(path.join(out, `${shape}-${i ? 'patched' : 'original'}.cpuprofile`), JSON.stringify(profile));
    rows.push({ shape, parser: i ? 'patched' : 'original', ms, nodes: nodes(tree).length });
  }
  for (const at of [20, source.length]) {
    const next = source.slice(0, at) + 'x' + source.slice(at);
    const changed = parsers.map((p, i) => {
      const inline = p.parseInline, calls = [];
      p.parseInline = function(text, offset) { calls.push({ utf16:text.length, offset }); return inline.call(this,text,offset); };
      const start = performance.now();
      try {
        const tree = p.parse(next, TreeFragment.applyChanges(TreeFragment.addTree(trees[i]), [{ fromA: at, toA: at, fromB: at, toB: at + 1 }]));
        invalidation.push({shape,parser:i?'patched':'original',editAt:at,sourceUtf16:next.length,elapsedMs:performance.now()-start,inline:calls});
        return tree;
      } finally { p.parseInline = inline; }
    });
    if (!isDeepStrictEqual(nodes(changed[0]), nodes(changed[1]))) throw Error('Large edit mismatch');
    checks++;
  }
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, rows, invalidation }, null, 2));
}
session.disconnect();
console.log({ checks, rows });
