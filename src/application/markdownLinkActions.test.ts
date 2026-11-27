import { describe, expect, it } from 'vitest';
import { planMarkdownLink, planMarkdownLinkInsertion, planMarkdownLinkTemplate, queryMarkdownLinks, type MarkdownLinkAction } from './markdownLinkActions';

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


describe('confirmed inline link insertion', () => {
  it('wraps exactly the selected span without changing EOL, surrounding text or inline formatting', () => {
    const source = '🧩\r\n\r\n甲 **文字** 乙\r\n';
    const from = source.indexOf('**');
    expect(planMarkdownLinkInsertion(source, from, from + '**文字**'.length, address)).toEqual([
      { from, to: from + '**文字**'.length, expected: '**文字**', insert: '[**文字**](<https://example.test/path?q=1&amp;v=2>)' },
    ]);
  });
  it.each(['`代码`', '[现有](https://example.test/)', '第一行\n第二行', '<https://example.test/>'])('rejects ambiguous selection %s', source => {
    const from = source.startsWith('`') ? 1 : 0;
    const to = source.startsWith('`') ? source.length - 1 : source.length;
    expect(() => planMarkdownLinkInsertion(source, from, to, address)).toThrow();
  });
  it('rejects an unsafe destination before creating a patch', () => {
    expect(() => planMarkdownLinkInsertion('链接', 0, 2, 'javascript:alert(1)')).toThrow('HTTP/HTTPS');
  });
});

describe('Cherry immediate link template', () => {
  it.each([
    ['项目文档', '[项目文档](http://url.com) '],
    ['', '[超链接](http://url.com) '],
    ['https://example.test/guide', '[超链接](https://example.test/guide)'],
    ['https://example.test/a(b)?x=1&y=2', '[超链接](<https://example.test/a(b)?x=1&amp;y=2>)'],
  ])('uses the approved source for %j', (source, insert) => {
    expect(planMarkdownLinkTemplate(source, 0, source.length)).toEqual({ from: 0, to: source.length, expected: source, insert });
  });
  it.each(['```\n代码\n```', '[已有](https://example.test/)', '跨\r\n行', '  '])('refuses unsupported text %j', source => {
    expect(() => planMarkdownLinkTemplate(source, 0, source.length)).toThrow();
  });
});
