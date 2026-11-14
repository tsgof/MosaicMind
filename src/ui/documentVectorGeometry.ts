import { cachedShortDocumentLines, shortDocumentLines, type ShortDocumentCache } from './shortDocumentVectorLines';

/** Native DOM owns shaping, wrapping, selection and copying. Only visible lines
 * are sampled, by binary search over line positions, never one Range per char. */
export interface DocumentLine {
  text: string;
  x: number;
  y: number;
  font: string;
  color: string;
  spacing: string;
  direction: string;
  decoration: string;
}
export interface DocumentViewport { left: number; top: number; right: number; bottom: number; scale: number }

export function documentViewport(root: HTMLElement): DocumentViewport {
  const bounds = root.getBoundingClientRect();
  const css = getComputedStyle(root);
  const extra = css.boxSizing === 'border-box' ? 0 : ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((total, name) => total + (Number.parseFloat(css[name as 'paddingLeft']) || 0), 0);
  const scale = bounds.width / (Number.parseFloat(css.width) + extra || bounds.width) || 1;
  const left = bounds.left + root.clientLeft * scale, top = bounds.top + root.clientTop * scale;
  const result = { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(innerWidth, bounds.right - (root.offsetWidth - root.clientWidth - root.clientLeft) * scale), bottom: Math.min(innerHeight, bounds.bottom - (root.offsetHeight - root.clientHeight - root.clientTop) * scale), scale };
  for (let parent = root.parentElement; parent; parent = parent.parentElement) {
    const css = getComputedStyle(parent);
    const box = parent.getBoundingClientRect();
    if (/auto|scroll|hidden|clip/.test(css.overflowY)) { result.top = Math.max(result.top, box.top); result.bottom = Math.min(result.bottom, box.bottom); }
    if (/auto|scroll|hidden|clip/.test(css.overflowX)) { result.left = Math.max(result.left, box.left); result.right = Math.min(result.right, box.right); }
  }
  return result;
}

export function visibleDocumentLines(root: HTMLElement, viewport: DocumentViewport, cache?: ShortDocumentCache): DocumentLine[] {
  const lines: DocumentLine[] = [];
  if (viewport.bottom <= viewport.top || viewport.right <= viewport.left) return lines;
  const range = document.createRange();
  const boundaries = new Map<HTMLElement, DOMRect>();
  const skip = 'svg,input,textarea,select,.vector-text,.sr-only,.katex-mathml,script,style';
  const visit = (element: HTMLElement, inherited: readonly string[] = []) => {
    if (element !== root && element.matches(skip)) return;
    const box = element.getBoundingClientRect();
    if (box.bottom < viewport.top || box.top > viewport.bottom || !box.width || !box.height) return;
    const css = getComputedStyle(element);
    if (css.display === 'none' || css.visibility !== 'visible') return;
    const decorations = new Set(inherited);
    for (const line of css.textDecorationLine.split(' ')) if (line === 'underline' || line === 'overline' || line === 'line-through') decorations.add(line);
    const decoration = [...decorations].join(' ') || 'none';
    for (const child of element.childNodes) {
      if (child instanceof HTMLElement) { visit(child, [...decorations]); continue; }
      if (!(child instanceof Text) || !child.length) continue;
      const length = child.length;
      // Browser hit-testing can resolve line endpoints directly. In particular,
      // repeated character Ranges on a single 1MiB text node rescan its long
      // layout and are too slow even when the character offsets are bisected.
      range.selectNodeContents(child);
      const rects = Array.from(range.getClientRects());
      const visible = rects.filter(rect => rect.height && rect.bottom >= viewport.top && rect.top <= viewport.bottom);
      // CM already virtualizes its lines. An entirely visible single run needs
      // one Range box, not two native caret hit-tests through the editor tree.
      const single = visible[0];
      if (rects.length === 1 && visible.length === 1 && single && length < 4096 && !child.data.includes('\t') && single.left >= viewport.left && single.right <= viewport.right) {
        const rect = single;
        lines.push({ text: child.data, x: ((css.direction === 'rtl' ? rect.right : rect.left) - viewport.left) / viewport.scale,
          y: (rect.top - viewport.top + rect.height / 2) / viewport.scale,
          font: css.font, color: css.color, spacing: css.letterSpacing, direction: css.direction, decoration });
        continue;
      }
      if (length < 4096 && !/[\u0590-\u08ff]/.test(child.data)) {
        const boundary = cache ? element.closest<HTMLElement>('.cm-line') : null;
        if (cache && boundary) {
          let bounds = boundaries.get(boundary);
          if (!bounds) { bounds = boundary.getBoundingClientRect(); boundaries.set(boundary, bounds); }
          lines.push(...cachedShortDocumentLines(child, css, viewport, decoration, cache, boundary, bounds));
        } else lines.push(...shortDocumentLines(child, css, viewport, decoration));
        continue;
      }
      const nativeLines: DocumentLine[] = [];
      let nativeComplete = typeof document.caretPositionFromPoint === 'function';
      if (nativeComplete) for (const rect of visible) {
        if (!rect.width) continue;
        const y = Math.max(viewport.top + .5, Math.min(viewport.bottom - .5, rect.top + rect.height / 2));
        const a = document.caretPositionFromPoint(Math.max(viewport.left + .1, rect.left + .1), y);
        const b = document.caretPositionFromPoint(Math.min(viewport.right - .1, rect.right - .1), y);
        if (a?.offsetNode !== child || b?.offsetNode !== child) { nativeComplete = false; break; }
        const start = Math.min(a.offset, b.offset), end = Math.max(a.offset, b.offset);
        nativeLines.push({ text: child.data.slice(start, end), x: ((css.direction === 'rtl' ? rect.right : rect.left) - viewport.left) / viewport.scale,
          y: (rect.top - viewport.top + rect.height / 2) / viewport.scale,
          font: css.font, color: css.color, spacing: css.letterSpacing, direction: css.direction, decoration });
      }
      if (nativeComplete) { lines.push(...nativeLines); continue; }
      const rectAt = (offset: number) => {
        range.setStart(child, Math.min(offset, length - 1));
        range.setEnd(child, Math.min(offset + 1, length));
        return range.getBoundingClientRect();
      };
      // Text baselines increase monotonically in the horizontal writing modes
      // used by source, evidence and history. Skip offscreen prefixes logarithmically.
      let low = 0, high = length;
      while (low < high) { const mid = (low + high) >>> 1; if (rectAt(mid).bottom < viewport.top) low = mid + 1; else high = mid; }
      let start = low;
      while (start < length) {
        const first = rectAt(start);
        if (first.top > viewport.bottom) break;
        low = start + 1; high = length;
        while (low < high) { const mid = (low + high) >>> 1; if (rectAt(mid).top <= first.top + .5) low = mid + 1; else high = mid; }
        const end = low;
        range.setStart(child, start); range.setEnd(child, end);
        const rect = range.getBoundingClientRect();
        const size = Number.parseFloat(css.fontSize);
        // Browser Range height is the font em box. SVG central baseline uses the
        // same box, avoiding per-character measurement or a duplicate layout tree.
        lines.push({ text: child.data.slice(start, end), x: ((css.direction === 'rtl' ? rect.right : rect.left) - viewport.left) / viewport.scale,
          y: (rect.top - viewport.top) / viewport.scale + (rect.height / viewport.scale - size) / 2 + size / 2,
          font: css.font, color: css.color, spacing: css.letterSpacing, direction: css.direction, decoration });
        start = end;
      }
    }
  };
  visit(root);
  return lines;
}
