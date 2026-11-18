import { describe, expect, it } from 'vitest';
import { planMarkdownLink, queryMarkdownLinks, type MarkdownLinkAction } from './markdownLinkActions';

const address = 'https://example.test/path?q=1&v=2';
function apply(source: string, linkFrom: number, action: MarkdownLinkAction) {
  const [patch] = planMarkdownLink({ source, linkFrom, action });
  expect(patch?.expected).toBe(source.slice(patch?.from, patch?.to));
  return source.slice(0, patch!.from) + patch!.insert + source.slice(patch!.to);
}

describe('inline link source transactions', () => {
  it.each(['https://example.test/old(a)', '<https://example.test/old(a)>'])(
    'replaces %s without touching CRLF, title, label or other text',
    (destination) => {
      const label = String.raw`**带 \[格式\]** 🧩`;
      const source = `前言🧩\r\n\r\n前 [${label}](${destination} "old title") 尾\r\n`;
      const at = source.indexOf('[');
      expect(queryMarkdownLinks(source)).toMatchObject([{ from: at, url: 'https://example.test/old(a)' }]);
      expect(apply(source, at, { kind: 'set', url: address })).toBe(
        source.replace(destination, `<${address.replace('&', '&amp;')}>`),
      );
      expect(apply(source, at, { kind: 'unlink' })).toBe(`前言🧩\r\n\r\n前 ${label} 尾\r\n`);
    },
  );
  it('excludes nonvisual, non-HTTP, automatic, reference and multiline links', () => {
    const source =
      'https://example.test/a\n\n<https://example.test/b>\n\n[ref][a]\n\n[a]: https://example.test/\n\n[x](mailto:hi@example.test)\n\n[multi\nline](https://example.test)\n\n`[code](https://example.test)`';
    expect(queryMarkdownLinks(source)).toEqual([]);
    expect(() => planMarkdownLink({ source, linkFrom: 0, action: { kind: 'unlink' } })).toThrow();
    expect(() => queryMarkdownLinks('x'.repeat(262145))).toThrow();
  });
  it.each(['## heading', '- list', 'https://example.test/label'])(
    'rejects unlink when it changes rendered meaning: %s',
    (label) => {
      const source = `[${label}](https://example.test/target)`;
      expect(queryMarkdownLinks(source)).toHaveLength(1);
      expect(() => planMarkdownLink({ source, linkFrom: 0, action: { kind: 'unlink' } })).toThrow('不能安全调整');
    },
  );
  it.each(['javascript:alert(1)', 'https://user:pass@example.test/', 'https://example.test/one\n[bad]'])(
    'rejects unsafe replacement %s',
    (url) => {
      expect(() =>
        planMarkdownLink({ source: '[x](https://example.test/)', linkFrom: 0, action: { kind: 'set', url } }),
      ).toThrow();
    },
  );
});
