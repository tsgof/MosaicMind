import type { SourcePatch } from './markdownPatch';

// Cherry Markdown 0.11.13, Editor.js toHalfWidth (Apache-2.0). Omit its no-op ASCII quote.
const conversions = new Map(Object.entries({
  '·': '`', '￥': '$', '、': '/', '：': ':', '【': '[', '】': ']',
  '（': '(', '）': ')', '《': '<', '》': '>', '「': '{', '」': '}',
}));
export const halfWidthFor = (symbol: string) => conversions.get(symbol);

export function planMarkdownHalfWidth(source: string, from: number, to: number, expected: string): SourcePatch | null {
  const insert = halfWidthFor(expected);
  return insert && Number.isSafeInteger(from) && from >= 0 && to === from + 1 && to <= source.length &&
    source.slice(from, to) === expected ? { from, to, expected, insert } : null;
}
