import { readFileSync } from 'node:fs';
import * as common from '@lezer/common';
import * as highlight from '@lezer/highlight';
import { describe, expect, it } from 'vitest';
import type { MarkdownParser } from '@lezer/markdown';
import { withBoundedLinkScans } from '../../tooling/lezerLinks';
import { markdownPlainRuns } from './markdownPlainRuns';

const source = readFileSync(new URL('../../node_modules/@lezer/markdown/dist/index.js', import.meta.url), 'utf8');
// Test-only execution of installed upstream code provides an unmodified oracle
// even when Vite applies the production transform to normal module imports.
function load(code: string): MarkdownParser {
  const body = code.replace(/^import \{([^}]+)\} from '@lezer\/(common|highlight)';$/gm, (_m, names: string, module: string) => `const {${names}} = ${module};`)
    .replace(/export \{[^}]+\};\s*$/, 'return parser.configure([GFM, Subscript, Superscript, Emoji, plainRuns]);');
  return new Function('common', 'highlight', 'plainRuns', body)(common, highlight, markdownPlainRuns) as MarkdownParser;
}
const original = load(source), optimized = load(withBoundedLinkScans(source));
const nodes = (tree: common.Tree) => { const result: [string, number, number][] = []; tree.iterate({ enter: n => { result.push([n.name, n.from, n.to]); } }); return result; };

describe('bounded Lezer scans preserve the complete upstream tree', () => {
  it('preserves autolink candidates at ASCII and Unicode boundaries', () => {
    for (const prefix of ['', ' ', '中', '🧩', '\\', '_', '*', '[', '`']) {
      const text = Array.from({length:128}, (_, code) => `${prefix}${String.fromCharCode(code)}a+b@example.com www.example.com https://a.com/a_(b) mailto:a@b.com xmpp:a@b.com\n\n`).join('');
      expect(nodes(optimized.parse(text))).toEqual(nodes(original.parse(text)));
    }
  });
  it('fails closed on source drift or a second transform', () => {
    expect(() => withBoundedLinkScans('changed')).toThrow('requires review');
    expect(() => withBoundedLinkScans(withBoundedLinkScans(source))).toThrow('requires review');
    expect(() => withBoundedLinkScans(source.replace('mailto:|xmpp:', 'mailto:|xmpp:|other:'))).toThrow('requires review');
  });
  it.each([
    '[outer [inner](url) rest](dest) ![image [link](u)](i)',
    '[before][ref]\r\n\r\n> [in block][ref]\r\n\r\n[ref]: <https://a.com> "title"\r\n',
    '| a | b |\n|---|---|\n|www.example.com|[x](a_(b))|\n\n- [ ] **保留**\n',
    '\ufeff🧩 e\u0301  \\* \\[escape] `[code](a)` **nested *em* [link](a)**  \r\n',
    '![outer [unclosed www.example.com a@b.com http://a.com/a_[b]](image)',
    '[x](a) www.example.com '.repeat(600),
    '[unclosed [x](a) www.example.com '.repeat(600),
    '*未完成 [链接](https://example.com/ '.repeat(600),
  ])('matches every node name and UTF-16 position, including edit reinterpretation: %#', text => {
    let previous = text, tree = optimized.parse(text);
    expect(nodes(tree)).toEqual(nodes(original.parse(text)));
    for (const inserted of ['[', '](url)', '\\', '\n\n[ref]: /changed\n', '', '**']) {
      const at = Math.min(15, text.length), next = text.slice(0, at) + inserted + text.slice(at);
      const fragments = common.TreeFragment.applyChanges(common.TreeFragment.addTree(tree), [{ fromA: at, toA: at + previous.length - text.length, fromB: at, toB: at + inserted.length }]);
      tree = optimized.parse(next, fragments);
      expect(nodes(tree)).toEqual(nodes(original.parse(next)));
      previous = next;
    }
  });
});
