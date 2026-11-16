import type { EditorView } from '@codemirror/view';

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

export function moveNativePage(input: HTMLTextAreaElement, view: EditorView, from: number, direction: number, extend: boolean) {
    // A textarea can be taller than the viewport. Its native PageDown would
    // move by that entire height. Use the real text geometry and pane height.
    const mirror = document.createElement('div'), style = getComputedStyle(input), rect = input.getBoundingClientRect();
    for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing']) mirror.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', left: `${rect.left}px`, top: `${rect.top - input.scrollTop}px`, width: `${input.clientWidth}px` });
    const text = document.createTextNode(input.value + '\u200b'); mirror.append(text); input.ownerDocument.body.append(mirror);
    try {
      const range = document.createRange(), at = (offset: number) => { range.setStart(text, offset); range.setEnd(text, offset + 1); return range.getBoundingClientRect(); };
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
    } finally { mirror.remove(); }
  }

