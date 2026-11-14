import type { FieldComposition, FieldPaint, FieldStyle } from './vectorFieldGeometry';

/** Browser wrapping, with binary offset searches for visible lines, never per-codepoint layout. */
export function measureTextarea(input: HTMLTextAreaElement, mirror: HTMLSpanElement, style: FieldStyle, composing?: FieldComposition | null): FieldPaint {
  const text = input.value || input.placeholder;
  const clip = {
    x: style.borderLeft + style.paddingLeft, y: style.borderTop + style.paddingTop,
    width: Math.max(0, input.clientWidth - style.paddingLeft - style.paddingRight),
    height: Math.max(0, input.clientHeight - style.paddingTop - style.paddingBottom),
  };
  const empty: FieldPaint = { text: '', placeholder: !input.value, ready: false, x: clip.x, y: clip.y, clip, selection: [], lines: [] };
  const bounds = input.getBoundingClientRect();
  if (!bounds.width || !bounds.height || typeof Range.prototype.getBoundingClientRect !== 'function') return empty;
  const shadow = mirror.shadowRoot ?? mirror.attachShadow({ mode: 'open' });
  let block = shadow.firstElementChild as HTMLDivElement | null;
  if (!block) {
    block = document.createElement('div');
    const marker = document.createElement('span');
    marker.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;vertical-align:baseline';
    block.append(marker, document.createTextNode(''));
    shadow.append(block);
  }
  const css = getComputedStyle(input);
  Object.assign(block.style, style.text, {
    position: 'absolute', width: `${clip.width}px`, padding: '0', border: '0', margin: '0',
    whiteSpace: input.wrap === 'off' ? 'pre' : 'pre-wrap', overflowWrap: 'break-word',
    wordBreak: css.wordBreak, tabSize: css.tabSize,
  });
  const source = block.lastChild as Text;
  if (source.data !== text) source.data = text;
  const origin = block.getBoundingClientRect();
  const scale = bounds.width / (input.offsetWidth || bounds.width);
  const range = document.createRange();
  const charRect = (offset: number) => {
    range.setStart(source, offset); range.setEnd(source, Math.min(text.length, offset + 1));
    return range.getBoundingClientRect();
  };
  const lowerBound = (from: number, predicate: (rect: DOMRect) => boolean) => {
    let left = from, right = text.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (predicate(charRect(middle))) right = middle; else left = middle + 1;
    }
    return left;
  };
  const baseline = block.firstElementChild!.getBoundingClientRect().top;
  const firstTop = text.length ? charRect(0).top : baseline;
  const visibleTop = origin.top + input.scrollTop * scale;
  const visibleBottom = visibleTop + clip.height * scale;
  const lines: NonNullable<FieldPaint['lines']> = [];
  let offset = lowerBound(0, rect => rect.bottom > visibleTop);
  while (offset < text.length) {
    const first = charRect(offset);
    if (first.top >= visibleBottom) break;
    const end = lowerBound(offset + 1, rect => rect.top > first.top + .5 * scale);
    range.setStart(source, offset); range.setEnd(source, end);
    const rect = range.getBoundingClientRect();
    lines.push({
      text: text.slice(offset, end).replace(/\n$/, ''),
      x: clip.x + ((style.text.direction === 'rtl' ? rect.right : rect.left) - origin.left) / scale - input.scrollLeft,
      y: clip.y + (baseline - origin.top + first.top - firstTop) / scale - input.scrollTop,
    });
    offset = end;
  }
  const selection: FieldPaint['selection'] = [];
  if (input.value && document.activeElement === input && input.selectionStart !== input.selectionEnd) {
    range.setStart(source, Math.min(text.length, input.selectionStart));
    range.setEnd(source, Math.min(text.length, input.selectionEnd));
    for (const rect of range.getClientRects()) {
      if (rect.bottom <= visibleTop || rect.top >= visibleBottom) continue;
      selection.push({ x: clip.x + (rect.left - origin.left) / scale - input.scrollLeft,
        y: clip.y + (rect.top - origin.top) / scale - input.scrollTop, width: rect.width / scale, height: rect.height / scale });
    }
  }
  let caret: FieldPaint['caret'];
  if (document.activeElement === input && !input.readOnly && !input.disabled && input.selectionStart === input.selectionEnd) {
    range.setStart(source, Math.min(text.length, input.selectionStart)); range.collapse(true);
    const rect = range.getBoundingClientRect();
    // A trailing newline has no native collapsed Range box. A zero-width
    // marker in this invisible layout mirror supplies its actual empty row.
    if (!rect.height) {
      const marker = document.createElement('span'); marker.textContent = '\u200b';
      range.insertNode(marker);
      const end = marker.getBoundingClientRect();
      caret = { x: clip.x + (end.left - origin.left) / scale - input.scrollLeft,
        y: clip.y + (end.top - origin.top) / scale - input.scrollTop, height: end.height / scale };
      // normalize() removes the empty Text node, breaking the next input read.
      // Restore this disposable mirror's single text node, never the textarea.
      block.replaceChildren(block.firstElementChild!, document.createTextNode(text));
    } else caret = { x: clip.x + (rect.left - origin.left) / scale - input.scrollLeft,
      y: clip.y + (rect.top - origin.top) / scale - input.scrollTop, height: rect.height / scale };
  }
  const composition: FieldPaint['selection'] = [];
  if (composing && input.value) {
    // A trailing empty-line caret can replace this disposable mirror's Text.
    const current = block.lastChild as Text;
    range.setStart(current, Math.min(text.length, composing.from));
    range.setEnd(current, Math.min(text.length, composing.from + composing.length));
    for (const rect of range.getClientRects()) {
      if (rect.bottom <= visibleTop || rect.top >= visibleBottom) continue;
      composition.push({ x: clip.x + (rect.left - origin.left) / scale - input.scrollLeft,
        y: clip.y + (rect.top - origin.top) / scale - input.scrollTop, width: rect.width / scale, height: rect.height / scale });
    }
  }
  return { ...empty, ready: true, lines, selection, composition, ...(caret ? { caret } : {}) };
}
