import type { EditorView, ViewUpdate } from '@codemirror/view';

export interface BlurBox { x: number; y: number; width: number; height: number }
const intersects = (a: DOMRect, b: DOMRect) => a.width > 0 && a.height > 0 && a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right;

/** Read only visible DOM text ranges. Skip images/widgets and entire offscreen subtrees. */
export function visibleTextBoxes(root: HTMLElement, clip: DOMRect): BlurBox[] {
  const boxes: BlurBox[] = [], range = document.createRange();
  let visited = 0;
  const walk = (node: Node) => {
    if (++visited > 6000 || boxes.length >= 2000) return;
    if (node instanceof HTMLElement) {
      if (node.matches('img,svg,canvas,video,textarea,button,.cm-gutters,.cm-native-live-slot,[aria-hidden="true"]')) return;
      if (!intersects(node.getBoundingClientRect(), clip)) return;
    }
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      range.selectNodeContents(node);
      if (node.textContent.length > 2048) {
        const start = document.caretPositionFromPoint?.(clip.left + 2, clip.top + 1);
        const end = document.caretPositionFromPoint?.(clip.right - 2, clip.bottom - 1);
        if (start?.offsetNode === node) range.setStart(node, start.offset);
        if (end?.offsetNode === node && end.offset >= range.startOffset) range.setEnd(node, end.offset);
      }
      for (const r of range.getClientRects()) if (intersects(r, clip)) boxes.push({
        x: Math.max(r.left, clip.left), y: Math.max(r.top, clip.top),
        width: Math.min(r.right, clip.right) - Math.max(r.left, clip.left),
        height: Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top),
      });
    } else for (const child of node.childNodes) walk(child);
  };
  // Markdown top-level blocks and CM's virtual line DOM are flow ordered.
  // Binary search avoids measuring every offscreen paragraph on each edit.
  const children = root.children;
  let low = 0, high = children.length;
  while (low < high) { const mid = (low + high) >>> 1;
    if (children[mid]!.getBoundingClientRect().bottom <= clip.top) low = mid + 1; else high = mid;
  }
  for (let i = low; i < children.length; i++) {
    const child = children[i]!;
    if (child.getBoundingClientRect().top >= clip.bottom) break;
    walk(child);
  }
  range.detach(); return boxes;
}

/** Native textarea has no text DOM. Measure scalar row widths on a detached
 * canvas, never clone editable text or touch selection/composition. Cache rows
 * across edits; only changed lines need new text measurement. */
export class NativeBlurGeometry {
  private canvas = document.createElement('canvas');
  private cache = new Map<string, number[]>();
  private signature = '';
  private offsets = [0];
  private document: EditorView['state']['doc'] | null = null;
  update(update: ViewUpdate) {
    if (!update.docChanged || this.document !== update.startState.doc) return;
    let first = update.startState.doc.lines;
    update.changes.iterChangedRanges(from => { first = Math.min(first, update.startState.doc.lineAt(from).number); });
    this.offsets.length = Math.min(this.offsets.length, first);
    this.document = update.state.doc;
  }
  boxes(input: HTMLTextAreaElement, clip: DOMRect, view: EditorView | null): BlurBox[] {
    const rect = input.getBoundingClientRect(), style = getComputedStyle(input), context = this.canvas.getContext('2d');
    if (!context || !intersects(rect, clip)) return [];
    const left = parseFloat(style.paddingLeft) || 0, right = parseFloat(style.paddingRight) || 0;
    const lineHeight = parseFloat(style.lineHeight) || 25, top = parseFloat(style.paddingTop) || 0;
    const width = input.clientWidth - left - right, font = style.font;
    const signature = `${font}/${width}/${input.wrap}/${style.tabSize}`;
    if (signature !== this.signature) { this.cache.clear(); this.offsets = [0]; this.signature = signature; }
    context.font = font;
    const measure = (text: string) => {
      let rows = this.cache.get(text);
      if (rows) return rows;
      rows = []; let row = 0;
      const space = context.measureText(' ').width, tab = space * (parseFloat(style.tabSize) || 2);
      // Browser native soft wrap: words, whitespace, and CJK opportunities.
      for (const token of text.match(/\t|[^\S\n]+|[^\s\u2e80-\uffff]+|[\u2e80-\uffff]/gu) ?? []) {
        const size = token === '\t' ? tab - row % tab : context.measureText(token).width;
        if (input.wrap !== 'off' && row && row + size > width) { rows.push(row); row = 0; }
        if (input.wrap !== 'off' && size > width) {
          for (const character of token) { const size = context.measureText(character).width;
            if (row && row + size > width) { rows.push(row); row = 0; } row += size;
          }
        } else row += size;
      }
      rows.push(row);
      if (this.cache.size >= 2048) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(text, rows); return rows;
    };
    const result: BlurBox[] = [];
    let y = rect.top + top - input.scrollTop;
    // Compatible live uses only the existing native active block, other visible
    // lines are measured from CM DOM. Standard native uses CM's persistent Text.
    const live = !!input.closest('.cm-native-live');
    const doc = !live ? view?.state.doc : undefined;
    if (doc && this.document !== doc) { this.offsets = [0]; this.document = doc; }
    const lines = doc ? null : input.value.split('\n');
    const count = doc?.lines ?? lines!.length;
    let first = 1;
    // Cached prefix heights locate deep scroll positions without measuring or
    // walking the entire source again on every keystroke/scroll tick.
    if (doc) {
      let low = 0, high = this.offsets.length - 1;
      const target = clip.top - y;
      while (low < high) { const mid = Math.ceil((low + high) / 2); if (this.offsets[mid]! <= target) low = mid; else high = mid - 1; }
      first = low + 1; y += this.offsets[low]!;
    }
    const origin = rect.top + top - input.scrollTop;
    for (let i = first; i <= count && y < clip.bottom; i++) {
      const text = doc ? doc.line(i).text : lines![i - 1]!;
      for (const row of measure(text)) {
        if (row > 0 && y + lineHeight > clip.top && y < clip.bottom) {
          const x = Math.max(rect.left + left - input.scrollLeft, clip.left);
          const end = Math.min(rect.left + left - input.scrollLeft + row, rect.right - right, clip.right);
          if (end > x) result.push({ x, y: Math.max(y, clip.top), width: end - x, height: Math.min(y + lineHeight, clip.bottom) - Math.max(y, clip.top) });
        }
        y += lineHeight;
      }
      if (doc) this.offsets[i] = y - origin;
    }
    return result;
  }
  dispose() { this.cache.clear(); this.offsets = [0]; this.document = null; this.canvas.width = this.canvas.height = 0; }
}
