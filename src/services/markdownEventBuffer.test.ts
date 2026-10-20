import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MarkdownEventBuffer } from './markdownEventBuffer';
import { withBufferedInlineEvents } from '../../tooling/markdownVisitor';

describe('inline resolver indexed storage', () => {
  it('preserves event identity and indexes through forward, nested and backward replacements', () => {
    const events = Array.from({ length: 24 }, (_, index) => ({ index }));
    const original = events.slice(), expected = events.slice(), buffer = new MarkdownEventBuffer(events);
    for (const [start, remove, insert] of [[3, 6, 2], [2, 10, 15], [18, 1, 0], [0, 2, 1], [5, 4, 3]]) {
      const added = Array.from({ length: insert! }, (_, index) => ({ index: 100 + index }));
      expected.splice(start!, remove!, ...added); buffer.splice(start!, remove!, added);
      expect(buffer.length).toBe(expected.length);
      expect(buffer.slice(0, buffer.length)).toEqual(expected);
      for (let i = 0; i < expected.length; i++) expect(buffer.get(i)).toBe(expected[i]);
    }
    expect(events).toEqual(original);
    expect(buffer.finish()).toBe(events);
    expect(events).toEqual(expected);
  });
  it.each([
    ['micromark-core-commonmark/lib/attention.js', 'resolveAllAttention'],
    ['micromark-extension-gfm-strikethrough/lib/syntax.js', 'resolveAllStrikethrough'],
  ])('requires review on dependency drift or repeated application: %s', (file, resolver) => {
    const source = readFileSync(new URL(`../../node_modules/${file}`, import.meta.url), 'utf8');
    const patched = withBufferedInlineEvents(source, 'helper', resolver);
    expect(patched).toContain('return buffer.finish()');
    expect(() => withBufferedInlineEvents(patched, 'helper', resolver)).toThrow('requires review');
    expect(() => withBufferedInlineEvents('changed', 'helper', resolver)).toThrow('requires review');
    expect(() => withBufferedInlineEvents(source + '\n// drift', 'helper', resolver)).toThrow('requires review');
  });
});
