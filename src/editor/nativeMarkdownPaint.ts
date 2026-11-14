import { documentViewport, type DocumentLine } from '../ui/documentVectorGeometry';
import { shortDocumentLines } from '../ui/shortDocumentVectorLines';
import { createDocumentPaint, paintDocumentLines } from '../ui/documentVectorPaint';
import { observeVectorLayout } from '../ui/vectorLayoutObservers';
import './nativeMarkdownPaint.css';

const ns = 'http://www.w3.org/2000/svg';
const properties = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature-settings', 'font-variation-settings', 'line-height', 'letter-spacing', 'word-spacing', 'direction', 'text-align', 'text-indent',
  'tab-size', 'word-break', 'overflow-wrap', 'padding', 'border-width', 'border-style', 'box-sizing'];

/** Disposable layout only. The original textarea owns input, composition and
 * selection, and CodeMirror remains the sole document/history authority.
 * Adjacent bounded Text nodes avoid repeated Ranges into a megabyte node.
 */
export class NativeMarkdownPaint {
  private mirror = document.createElement('div');
  private layer = createDocumentPaint();
  private glyphs = document.createElementNS(ns, 'g');
  private marks = document.createElementNS(ns, 'g');
  private chunks: Text[] = [];
  private tail = document.createTextNode('\u200b');
  private frame = 0;
  private composition: { from: number; length: number } | undefined;
  private resize: ResizeObserver | undefined;
  private unobserve: () => void;
  private events = ['input', 'select', 'keyup', 'click', 'scroll', 'focus', 'blur', 'compositionupdate', 'compositionend'];

  constructor(private input: HTMLTextAreaElement) {
    this.mirror.className = 'native-markdown-layout';
    this.mirror.setAttribute('aria-hidden', 'true');
    this.layer.classList.add('native-markdown-paint');
    this.layer.append(this.marks, this.glyphs);
    this.mirror.append(this.tail);
    for (const event of this.events) input.addEventListener(event, this.refresh);
    input.addEventListener('compositionstart', this.startComposition);
    input.addEventListener('compositionupdate', this.updateComposition);
    input.addEventListener('compositionend', this.endComposition);
    document.addEventListener('selectionchange', this.refresh);
    document.addEventListener('scroll', this.refresh, true);
    this.resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(this.refresh);
    this.resize?.observe(input);
    this.unobserve = observeVectorLayout(this.refresh);
    this.refresh();
  }

  refresh = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.paint);
  };

  private startComposition = () => { this.composition = { from: this.input.selectionStart, length: 0 }; this.refresh(); };
  private updateComposition = (event: CompositionEvent) => {
    if (this.composition) this.composition.length = event.data.length;
    this.refresh();
  };
  private endComposition = () => { this.composition = undefined; this.refresh(); };

  private syncText() {
    const value = this.input.value;
    // Keep unchanged prefix/suffix nodes, including while the native IME owns
    // transient input. This cache never writes back to the editor or textarea.
    let prefix = 0, offset = 0;
    while (prefix < this.chunks.length && value.startsWith(this.chunks[prefix]!.data, offset)) {
      offset += this.chunks[prefix++]!.length;
    }
    let suffix = this.chunks.length, end = value.length;
    while (suffix > prefix && end - this.chunks[suffix - 1]!.length >= offset && value.endsWith(this.chunks[suffix - 1]!.data, end)) {
      end -= this.chunks[--suffix]!.length;
    }
    const added: Text[] = [];
    while (offset < end) {
      let next = Math.min(end, offset + 2048);
      if (next < end && /[\uDC00-\uDFFF]/.test(value[next]!)) next--;
      const node = document.createTextNode(value.slice(offset, next));
      this.mirror.insertBefore(node, this.chunks[prefix] ?? this.tail);
      added.push(node); offset = next;
    }
    for (const node of this.chunks.slice(prefix, suffix)) node.remove();
    this.chunks.splice(prefix, suffix - prefix, ...added);
  }

  private paint = () => {
    const { input, mirror, layer } = this;
    const parent = input.parentElement;
    if (!parent || !input.isConnected || !input.offsetWidth || typeof Range.prototype.getBoundingClientRect !== 'function') return;
    if (mirror.parentElement !== parent) parent.append(mirror, layer);
    const css = getComputedStyle(input);
    for (const name of properties) mirror.style.setProperty(name, css.getPropertyValue(name));
    const border = parseFloat(css.borderLeftWidth) + parseFloat(css.borderRightWidth);
    Object.assign(mirror.style, { left: `${input.offsetLeft}px`, top: `${input.offsetTop}px`, width: `${input.clientWidth + border}px`, height: `${input.offsetHeight}px`,
      whiteSpace: input.wrap === 'off' ? 'pre' : css.whiteSpace === 'break-spaces' ? 'break-spaces' : 'pre-wrap', color: css.color });
    this.syncText();
    const actual = documentViewport(input), scale = actual.scale;
    const viewport = { ...actual, left: actual.left + input.scrollLeft * scale, right: actual.right + input.scrollLeft * scale,
      top: actual.top + input.scrollTop * scale, bottom: actual.bottom + input.scrollTop * scale };
    const bounds = input.getBoundingClientRect();
    Object.assign(layer.style, { left: `${input.offsetLeft + (actual.left - bounds.left) / scale}px`,
      top: `${input.offsetTop + (actual.top - bounds.top) / scale}px` });
    layer.setAttribute('width', String(Math.max(0, actual.right - actual.left) / scale));
    layer.setAttribute('height', String(Math.max(0, actual.bottom - actual.top) / scale));
    const range = document.createRange();
    const rectAt = (node: Text, end: boolean) => {
      range.setStart(node, end ? node.length - 1 : 0); range.setEnd(node, end ? node.length : 1);
      return range.getBoundingClientRect();
    };
    let low = 0, high = this.chunks.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (rectAt(this.chunks[mid]!, true).bottom < viewport.top) low = mid + 1; else high = mid;
    }
    const lines: DocumentLine[] = [];
    const visible: { node: Text; offset: number }[] = [];
    let offset = this.chunks.slice(0, low).reduce((sum, node) => sum + node.length, 0);
    for (let index = low; index < this.chunks.length; index++) {
      const node = this.chunks[index]!;
      if (rectAt(node, false).top > viewport.bottom) break;
      const next = shortDocumentLines(node, css, viewport, 'none');
      const previous = lines.at(-1), first = next[0];
      // An arbitrary cache boundary must not split a visible shaping run
      // (ligatures, combining sequences, emoji). Native tabs keep their own
      // measured anchors; all other same-row fragments join before SVG shaping.
      if (previous && first && Math.abs(previous.y - first.y) < .25 && index > low &&
        !this.chunks[index - 1]!.data.endsWith('\t') && !node.data.startsWith('\t')) {
        previous.text += first.text; next.shift();
      }
      lines.push(...next);
      visible.push({ node, offset }); offset += node.length;
    }
    const font = css.font || `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    paintDocumentLines(this.glyphs, lines.map(line => ({ ...line, font })));
    this.marks.replaceChildren();
    const focused = input.ownerDocument.activeElement === input;
    const mark = (rect: DOMRect, caret = false) => {
      if (!rect.height || rect.bottom < viewport.top || rect.top > viewport.bottom) return;
      const element = document.createElementNS(ns, 'rect');
      for (const [name, value] of Object.entries({ x: (rect.left - viewport.left) / scale, y: (rect.top - viewport.top) / scale,
        width: caret ? 1.5 : rect.width / scale, height: rect.height / scale })) element.setAttribute(name, String(value));
      element.setAttribute('class', caret ? 'native-svg-caret' : 'native-svg-selection'); this.marks.append(element);
    };
    if (focused && input.selectionStart !== input.selectionEnd) for (const { node, offset } of visible) {
      const start = Math.max(0, input.selectionStart - offset), end = Math.min(node.length, input.selectionEnd - offset);
      if (end <= start) continue;
      range.setStart(node, start); range.setEnd(node, end);
      for (const rect of range.getClientRects()) mark(rect);
    }
    if (focused && input.selectionStart === input.selectionEnd && !input.readOnly) {
      let position = input.selectionStart, node = this.tail;
      for (const chunk of this.chunks) { if (position < chunk.length) { node = chunk; break; } position -= chunk.length; }
      range.setStart(node, Math.min(node.length, position)); range.collapse(true);
      mark(range.getBoundingClientRect(), true);
    }
    if (this.composition) for (const { node, offset } of visible) {
      const start = Math.max(0, this.composition.from - offset);
      const end = Math.min(node.length, this.composition.from + this.composition.length - offset);
      if (end <= start) continue;
      range.setStart(node, start); range.setEnd(node, end);
      for (const rect of range.getClientRects()) {
        if (rect.bottom < viewport.top || rect.top > viewport.bottom) continue;
        const underline = document.createElementNS(ns, 'path');
        const x = (rect.left - viewport.left) / scale, y = (rect.bottom - viewport.top) / scale;
        underline.setAttribute('d', `M${x},${y}h${rect.width / scale}`);
        underline.setAttribute('class', 'native-svg-composition'); this.marks.append(underline);
      }
    }
    input.dataset.nativeVector = 'true';
  };

  destroy() {
    cancelAnimationFrame(this.frame); this.resize?.disconnect(); this.unobserve();
    for (const event of this.events) this.input.removeEventListener(event, this.refresh);
    this.input.removeEventListener('compositionstart', this.startComposition);
    this.input.removeEventListener('compositionupdate', this.updateComposition);
    this.input.removeEventListener('compositionend', this.endComposition);
    document.removeEventListener('selectionchange', this.refresh); document.removeEventListener('scroll', this.refresh, true);
    this.mirror.remove(); this.layer.remove(); delete this.input.dataset.nativeVector;
  }
}
