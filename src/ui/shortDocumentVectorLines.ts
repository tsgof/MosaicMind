import type { DocumentLine, DocumentViewport } from './documentVectorGeometry';

interface CachedRun {
  key: string;
  lines: DocumentLine[];
}
export type ShortDocumentCache = WeakMap<Text, CachedRun>;

/** A CM line is a native layout boundary. Cache only unchanged short runs in
 * the same line/text/style/width/visible interval. Coordinates stay relative to
 * that line, so edits above it can move the cached glyphs without remeasuring.
 * Weak keys disappear with CodeMirror's virtualized DOM. */
export function cachedShortDocumentLines(
  source: Text,
  css: CSSStyleDeclaration,
  viewport: DocumentViewport,
  decoration: string,
  cache: ShortDocumentCache,
  boundary: HTMLElement,
  box: DOMRect,
): DocumentLine[] {
  const scale = viewport.scale;
  const key = JSON.stringify([
    boundary.innerHTML,
    box.width,
    box.height,
    scale,
    Math.max(0, viewport.top - box.top),
    Math.min(box.height, viewport.bottom - box.top),
    css.font,
    css.letterSpacing,
    css.wordSpacing,
    css.tabSize,
    css.direction,
    css.textTransform,
    css.color,
    decoration,
  ]);
  const previous = cache.get(source);
  if (previous?.key === key)
    return previous.lines.map((line) => ({
      ...line,
      x: line.x + (box.left - viewport.left) / scale,
      y: line.y + (box.top - viewport.top) / scale,
    }));
  const lines = shortDocumentLines(source, css, viewport, decoration);
  cache.set(source, {
    key,
    lines: lines.map((line) => ({
      ...line,
      x: line.x - (box.left - viewport.left) / scale,
      y: line.y - (box.top - viewport.top) / scale,
    })),
  });
  return lines;
}

/** Native caret hit-testing traverses the whole editor and can trigger its
 * selection machinery. Short virtualized runs can locate wrapped rows with
 * bounded local Ranges instead. Long text nodes keep the separate viewport
 * hit-testing path; this is never a per-character scan of a document. */
export function shortDocumentLines(
  source: Text,
  css: CSSStyleDeclaration,
  viewport: DocumentViewport,
  decoration: string,
): DocumentLine[] {
  const range = document.createRange(),
    length = source.length,
    result: DocumentLine[] = [];
  const rectAt = (offset: number) => {
    range.setStart(source, offset);
    range.setEnd(source, Math.min(offset + 1, length));
    return range.getBoundingClientRect();
  };
  const lower = (from: number, predicate: (rect: DOMRect) => boolean) => {
    let left = from,
      right = length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (predicate(rectAt(middle))) right = middle;
      else left = middle + 1;
    }
    return left;
  };
  let start = lower(0, (rect) => rect.bottom >= viewport.top);
  const append = (from: number, to: number) => {
    if (from === to) return;
    range.setStart(source, from);
    range.setEnd(source, to);
    const rect = range.getBoundingClientRect();
    result.push({
      text: source.data.slice(from, to),
      x: ((css.direction === 'rtl' ? rect.right : rect.left) - viewport.left) / viewport.scale,
      y: (rect.top - viewport.top + rect.height / 2) / viewport.scale,
      font: css.font,
      color: css.color,
      spacing: css.letterSpacing,
      direction: css.direction,
      decoration,
    });
  };
  while (start < length) {
    const first = rectAt(start);
    if (first.top > viewport.bottom) break;
    const end = lower(start + 1, (rect) => rect.top > first.top + 0.5);
    // SVG whitespace does not advance to the DOM's native tab stops. Anchor
    // each non-tab segment to its own native range; tabs themselves have no ink.
    let segment = start,
      tab = source.data.indexOf('\t', segment);
    while (tab >= segment && tab < end) {
      append(segment, tab);
      segment = tab + 1;
      tab = source.data.indexOf('\t', segment);
    }
    append(segment, end);
    start = end;
  }
  return result;
}
