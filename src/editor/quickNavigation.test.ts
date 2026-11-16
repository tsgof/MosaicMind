import { expect, it } from 'vitest';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { navigationEntries, navigationHash, makeNavigationAnchor, resolveNavigationAnchor } from './quickNavigation';

const entries = (source: string) => navigationEntries(analyzeMarkdown(source).derived!);
const anchor = (source: string, index: number) => makeNavigationAnchor(source, entries(source)[index]!, {
  noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), revision: 3, localVersion: 8, sourceHash: navigationHash(source),
});
it('derives readable paragraph/heading summaries from the existing AST and raw CRLF UTF-16 positions', () => {
  const source = '# **标题**\r\n\r\n🧩 [链接](https://example.com) 与 `code`。\r\n';
  const result = entries(source);
  expect(result.map(entry => entry.text)).toEqual(['标题', '🧩 链接 与 code。']);
  expect(source.slice(result[1]!.start, result[1]!.end)).toBe('🧩 [链接](https://example.com) 与 `code`。');
  expect(result[1]).toMatchObject({ line: 3, column: 1, section: '标题' });
});
it('tracks unchanged paragraphs across inserted text, and refuses removed/changed or ambiguous targets', () => {
  const source = '开头。\r\n\r\n目标 🧩。\r\n\r\n结尾。';
  const fixed = anchor(source, 1), edited = '新增。\r\n\r\n' + source;
  expect(resolveNavigationAnchor(edited, entries(edited), fixed)?.text).toBe('目标 🧩。');
  for (const changed of [source.replace('目标 🧩。', ''), source.replace('目标 🧩。', '目标已更改。'), source + '\r\n\r\n' + source]) {
    expect(resolveNavigationAnchor(changed, entries(changed), fixed)).toBeNull();
  }
});
it('does not adopt the remaining duplicate after the original was deleted', () => {
  const source = '左侧。\n\n重复。\n\n右侧。\n\n重复。\n\n尾部。', fixed = anchor(source, 1);
  const deleted = source.replace('左侧。\n\n重复。\n\n右侧。', '左侧。\n\n右侧。');
  expect(resolveNavigationAnchor(deleted, entries(deleted), fixed)).toBeNull();
});
it('rejects stale snapshots and CRLF/surrogate splits when creating an anchor', () => {
  const source = '🧩\r\n正文', fixed = anchor(source, 0), entry = entries(source)[0]!;
  expect(() => makeNavigationAnchor(source, { ...entry, start: 1 }, fixed.snapshot)).toThrow();
  expect(() => makeNavigationAnchor(source, { ...entry, start: 3 }, fixed.snapshot)).toThrow();
  expect(() => makeNavigationAnchor(source + '新增', entry, fixed.snapshot)).toThrow();
});
