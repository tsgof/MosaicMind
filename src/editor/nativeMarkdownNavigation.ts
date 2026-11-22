import type { EditorView } from '@codemirror/view';

/** Native input owns its selection; the projected CM text is not another editor. */
export function clearProjectedDomSelection(view: EditorView) {
  const selection = view.contentDOM.ownerDocument.getSelection();
  if (selection?.anchorNode && view.contentDOM.contains(selection.anchorNode)) selection.removeAllRanges();
}

export function nativeCaretGeometry(input: HTMLTextAreaElement, position = input.selectionStart) {
      // A mirror preserves textarea wrapping when revealing search/TOC targets.
      const mirror = document.createElement('div'), style = input.ownerDocument.defaultView!.getComputedStyle(input);
      for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break']) mirror.style.setProperty(property, style.getPropertyValue(property));
      Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', width: `${input.clientWidth}px`, whiteSpace: input.wrap === 'off' ? 'pre' : 'pre-wrap' });
      mirror.textContent = input.value.slice(0, position);
      const caret = document.createElement('span'); caret.textContent = '\u200b'; mirror.append(caret);
      input.ownerDocument.body.append(mirror);
      const geometry = { top: caret.offsetTop, left: caret.offsetLeft, lineHeight: parseFloat(style.lineHeight) || 24 };
      mirror.remove();
      return geometry;
}
export function revealSourceSelection(input: HTMLTextAreaElement, view: EditorView) {
      const { top, left, lineHeight } = nativeCaretGeometry(input, view.state.selection.main.head);
      if (top < input.scrollTop || top + lineHeight > input.scrollTop + input.clientHeight) input.scrollTop = Math.max(0, top - input.clientHeight / 2);
      if (input.wrap === 'off') input.scrollLeft = Math.max(0, left - input.clientWidth / 2);
}

export function revealLiveSelection(input: HTMLTextAreaElement, view: EditorView, from: number, blockTop: number) {
    const mirror = document.createElement('div'), style = getComputedStyle(input);
    for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing']) mirror.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', width: `${input.clientWidth}px` });
    const head = view.state.selection.main.head - from;
    mirror.append(document.createTextNode(input.value.slice(0, head)));
    const caret = document.createElement('span'); caret.textContent = '\u200b'; mirror.append(caret, document.createTextNode(input.value.slice(head)));
    input.ownerDocument.body.append(mirror);
    const rect = input.getBoundingClientRect(), pane = view.scrollDOM.getBoundingClientRect();
    const top = rect.top + caret.offsetTop - input.scrollTop, height = parseFloat(style.lineHeight) || 27;
    if (top < pane.top || top + height > pane.bottom) view.scrollDOM.scrollTop = blockTop + caret.offsetTop - view.scrollDOM.clientHeight / 2;
    if (input.wrap === 'off') input.scrollLeft = Math.max(0, caret.offsetLeft - input.clientWidth / 2);
    mirror.remove();
  }

/** Mirror a native textarea without changing focus, scroll or the actual selection. */
export function withNativeTextGeometry<T>(input: HTMLTextAreaElement, measure: (rectAt: (from: number, to: number) => DOMRect) => T): T {
    const document = input.ownerDocument;
    const mirror = document.createElement('div'), style = getComputedStyle(input), rect = input.getBoundingClientRect();
    for (const property of ['font', 'line-height', 'padding', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing', 'direction', 'text-align']) mirror.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', left: `${rect.left + input.clientLeft}px`, top: `${rect.top + input.clientTop}px`, width: `${input.clientWidth}px`, height: `${input.clientHeight}px`, overflow: 'hidden', border: '0' });
    const text = document.createTextNode(input.value + '\u200b'); mirror.append(text); document.body.append(mirror);
    try {
      mirror.scrollTop = input.scrollTop;
      mirror.scrollLeft = input.scrollLeft;
      const range = document.createRange();
      return measure((from, to) => { range.setStart(text, from); range.setEnd(text, to); return range.getBoundingClientRect(); });
    } finally { mirror.remove(); }
}

/** The actual top wrapped row, in textarea-local UTF-16 offsets. */
export function nativeViewportPosition(input: HTMLTextAreaElement, top = input.getBoundingClientRect().top + input.clientTop) {
  if (!input.value.length) return { position: 0, inset: 0 };
  return withNativeTextGeometry(input, at => {
    let low = 0, high = input.value.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (at(mid, mid + 1).bottom <= top) low = mid + 1; else high = mid;
    }
    return { position: low, inset: top - at(low, low + 1).top };
  });
}

export function moveNativePage(input: HTMLTextAreaElement, view: EditorView, from: number, direction: number, extend: boolean) {
    // A textarea can be taller than the viewport. Its native PageDown would
    // move by that entire height. Use the real text geometry and pane height.
    withNativeTextGeometry(input, rectAt => {
      const at = (offset: number) => rectAt(offset, offset + 1);
      const rect = input.getBoundingClientRect();
      const current = at(view.state.selection.main.head - from), y = current.top + direction * view.scrollDOM.clientHeight * .9;
      let head: number;
      const fullTop = rect.top - input.scrollTop;
      if (y < fullTop || y >= fullTop + input.scrollHeight) head = view.posAtCoords({ x: current.left, y }, false) ?? (direction < 0 ? 0 : view.state.doc.length);
      else {
        let low = 0, high = input.value.length;
        while (low < high) { const mid = (low + high) >>> 1; if (at(mid).bottom <= y) low = mid + 1; else high = mid; }
        const row = at(low).top;
        let best = low, distance = Infinity;
        for (let pos = low; pos <= input.value.length; pos++) {
          const box = at(pos); if (box.top > row + 1) break;
          const next = Math.abs(box.left - current.left); if (next < distance) { best = pos; distance = next; }
        }
        if (best > 0 && /[\uDC00-\uDFFF]/.test(input.value[best] ?? '')) best--;
        head = from + best;
      }
      view.dispatch({ selection: { anchor: extend ? view.state.selection.main.anchor : head, head } });
    });
  }


/** A projected line is readonly in CM, so navigate the actual native wrapped row. */
export function moveNativeRowBoundary(input: HTMLTextAreaElement, view: EditorView, offset: number, event: KeyboardEvent) {
  if ((event.key !== 'Home' && event.key !== 'End') || event.ctrlKey || event.metaKey || event.altKey ||
    !view.contentDOM.querySelector('.cm-native-source-line')) return false;
  const selection = view.state.selection.main, forward = event.key === 'End';
  const local = selection.head - offset;
  if (local < 0 || local > input.value.length) return false;
  const lineHeight = parseFloat(getComputedStyle(input).lineHeight);
  const target = !input.clientWidth || input.scrollHeight <= lineHeight + 3
    ? (forward ? input.value.length : 0)
    : withNativeTextGeometry(input, at => {
    const row = at(local, local + 1).top;
    let low = forward ? local : 0, high = forward ? input.value.length : local;
    while (low < high) {
      const mid = (low + high) >>> 1, top = at(mid, mid + 1).top;
      if (forward ? top <= row + 1 : top < row - 1) low = mid + 1; else high = mid;
    }
    return low > 0 && /[\uDC00-\uDFFF]/u.test(input.value[low] ?? '') ? low - 1 : low;
  });
  const head = offset + target;
  view.dispatch({ selection: { anchor: event.shiftKey ? selection.anchor : head, head }, scrollIntoView: true });
  return true;
}
