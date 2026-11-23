import { describe, expect, it } from 'vitest';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { ScrollSyncGuard, sourceStats, validMapping } from './markdownDerived';

describe('derived outline, block mapping and source statistics', () => {
  it('uses actual AST headings, excluding code, HTML and Front Matter; IDs stay unique and stable', () => {
    const source = '---\r\n# no front matter heading\r\n---\n\n# 中文 🧩\n\n## 中文 🧩\n\n# 中文 🧩-1\n\n#\n\n```\n# no code heading\n```\n\n<div>\n# no HTML heading\n</div>\n';
    const derived = analyzeMarkdown(source).derived!;
    expect(derived.outline.map(x => [x.text, x.depth, x.key])).toEqual([['中文 🧩', 1, '中文-🧩'], ['中文 🧩', 2, '中文-🧩-1'], ['中文 🧩-1', 1, '中文-🧩-1-1'], ['（空标题）', 1, 'section']]);
    expect(derived.outline[0]?.start).toBe(source.indexOf('# 中文'));
    expect(derived.outline[0]?.line).toBe(5);
    expect(analyzeMarkdown(source).derived!.outline).toEqual(derived.outline);
    expect(derived.blocks.some(block => block.type === 'code')).toBe(true);
    expect(source).not.toContain('<a id=');
  });
  it('distinguishes Han characters, English words, code points and normalized line separators', () => {
    expect(sourceStats('# 中文 hello-world can\'t 🧩 e\u0301\r\n')).toEqual({ characters: 28, han: 2, english: 3 });
    expect(sourceStats('a\r\nb\rc\n')).toEqual({ characters: 6, han: 0, english: 3 });
  });
  it('keeps duplicate and literal numeric-suffix heading anchors compatible while reusing the next suffix', () => {
    const source = '# a\n\n# a-1\n\n# a\n\n# a-2\n\n# a\n\n# a-1\n\n# a\n';
    expect(analyzeMarkdown(source).derived!.outline.map(entry => entry.key)).toEqual(['a', 'a-1', 'a-2', 'a-2-1', 'a-3', 'a-1-1', 'a-4']);
  });
  it('rejects wrong document, stale versions and preview failure', () => {
    const result = { noteId: 'one', localVersion: 3 };
    expect(validMapping(result, 'one', 3)).toBe(true);
    expect(validMapping(result, 'two', 3)).toBe(false);
    expect(validMapping(result, 'one', 4)).toBe(false);
    expect(validMapping(result, 'one', 3, true)).toBe(false);
    expect(validMapping(null, 'one', 3)).toBe(false);
  });
  it('suppresses destination echoes, accepts user intent, and stops when disabled', () => {
    const guard = new ScrollSyncGuard();
    expect(guard.accept('source', 0)).toBe(true); guard.program('preview', 0);
    expect(guard.accept('preview', 100)).toBe(false); expect(guard.accept('source', 100)).toBe(true);
    guard.user('preview'); expect(guard.accept('preview', 100)).toBe(true);
    guard.program('source', 200); expect(guard.accept('source', 300)).toBe(false);
    expect(guard.accept('source', 500)).toBe(true);
    guard.enabled = false; expect(guard.accept('source', 600)).toBe(false); expect(guard.accept('preview', 600)).toBe(false);
  });
});

it('counts logical lines and actual Markdown structure, not heading, code or hidden markup lookalikes', () => {
  const source = [
    '---', 'thumbnail: "![fake](front.png)"', '---', '', '# Title', '', 'Two source lines', 'in one paragraph.', '',
    '> Quoted paragraph.', '', '![Direct](example.png) and ![ref][id]', '', '[id]: example.png', '',
    '```md', '![fake](literal.png)', '```', '', '    indented code', '',
    ':unknown[![fake](directive.png)]', '', ':::unknown', '![fake](unknown.png)', ':::', '',
    '<img src="blocked.png">', '', '+++ Disclosure', 'Detail paragraph.', '+++', '',
    ':::tabs', ':: One', 'First tab body.', ':: Two', 'Second tab body.', ':::', '',
  ].join('\r\n');
  expect(analyzeMarkdown(source).derived?.structure).toEqual({ lines: 40, paragraphs: 7, images: 2, codeBlocks: 2 });
  expect(analyzeMarkdown('a\rb\n\r\n').derived?.structure).toEqual({ lines: 4, paragraphs: 1, images: 0, codeBlocks: 0 });
  expect(analyzeMarkdown('').derived?.structure).toEqual({ lines: 1, paragraphs: 0, images: 0, codeBlocks: 0 });
});
