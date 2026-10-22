import { redo, undo } from '@codemirror/commands';
import { EditorSelection, Prec, StateField, Transaction } from '@codemirror/state';
import { Decoration, EditorView, runScopeHandlers, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { liveInputRange } from './markdownLive';
export { nativeMarkdownElement, focusMarkdownInput } from './markdownInputFocus';

// WebView2 149 can drop alternate IME commits before sending any DOM input event
// (https://github.com/MicrosoftEdge/WebView2Feedback/issues/5625). A textarea
// avoids that native input path; CodeMirror still owns commands, source and history.
export function needsNativeMarkdownInput(mode: 'auto' | 'standard' | 'compatible', desktop: boolean, userAgent: string) {
  return mode === 'compatible' || (mode === 'auto' && desktop && /Windows/.test(userAgent) && /Edg\/149\./.test(userAgent));
}

class NativeMarkdownInput {
  readonly input: HTMLTextAreaElement;
  private composing = false;
  private ending: ReturnType<typeof setTimeout> | undefined;
  private applying = false;
  private inputRange: { from: number; to: number } | undefined;
  private document: EditorView['state']['doc'] | undefined;
  private text = '';
  private live = false;
  private window = { from: 0, to: 0 };
  private relocating = false;
  private sourceScroll = { top: 0, left: 0 };
  private dragAnchor: number | null = null;
  private bridgingDrag = false;
  private projectedPointer = false;
  private focused = false;
  private reveal = false;
  private layoutKey = '';
  private blockTop = 0;
  private expectedScroll: number | null = null;
  private focusAfterMouse: ReturnType<typeof setTimeout> | undefined;

  private source() {
    if (this.document !== this.view.state.doc) {
      this.document = this.view.state.doc;
      this.text = this.live ? this.document.sliceString(this.window.from, this.window.to) : this.document.toString();
    }
    return this.text;
  }

  constructor(private view: EditorView, private wrap: () => boolean, private liveMode: () => boolean) {
    const input = this.input = document.createElement('textarea');
    input.className = 'markdown-native-input';
    input.setAttribute('aria-label', '笔记正文');
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'off');
    input.addEventListener('input', this.onInput);
    input.addEventListener('beforeinput', this.beforeInput);
    input.addEventListener('compositionstart', this.startComposition);
    input.addEventListener('compositionend', this.endComposition);
    input.addEventListener('keydown', this.keydown);
    input.addEventListener('select', this.readSelection);
    input.addEventListener('click', this.readSelection);
    input.addEventListener('keyup', this.readSelection);
    input.addEventListener('blur', this.blur);
    input.addEventListener('focus', this.focus);
    input.addEventListener('scroll', this.nativeScroll);
    input.ownerDocument.addEventListener('selectionchange', this.selectionChanged, true);
    input.ownerDocument.addEventListener('focusin', this.focusChanged);
    input.ownerDocument.addEventListener('mousemove', this.dragSelection);
    input.ownerDocument.addEventListener('mouseup', this.endDrag);
    view.scrollDOM.addEventListener('mousedown', this.projectedMouseDown, true);
    view.scrollDOM.addEventListener('scroll', this.outerScroll);
    view.dom.append(input);
    this.writeState();
  }

  private selection() {
    const { selectionStart: from, selectionEnd: to, selectionDirection } = this.input;
    const offset = this.live ? this.window.from : 0;
    return EditorSelection.single(offset + (selectionDirection === 'backward' ? to : from), offset + (selectionDirection === 'backward' ? from : to));
  }

  private readInput = (userEvent = 'input.type') => {
    if (this.composing || this.view.state.readOnly) return;
    const before = this.source(), after = this.input.value;
    const selection = this.selection();
    const range = this.inputRange;
    this.inputRange = undefined;
    if (before === after) { this.readSelection(); return; }
    let from = 0, end = before.length, endAfter = after.length;
    if (range) {
      const offset = this.live ? this.window.from : 0;
      const start = Math.min(range.from, selection.main.from - offset);
      const finish = Math.max(range.to, before.length - (after.length - (selection.main.to - offset)));
      const finishAfter = finish + after.length - before.length;
      // Native selection bounds give a local candidate. Verify both untouched
      // sides with the engine's string comparison, then retain the exact diff fallback.
      if (finishAfter >= start && before.slice(0, start) === after.slice(0, start) && before.slice(finish) === after.slice(finishAfter)) {
        from = start; end = finish; endAfter = finishAfter;
      }
    }
    // Identical text around the cursor makes a plain string diff ambiguous.
    // Bound it by the native selection so original mixed EOLs stay in place.
    const offset = this.live ? this.window.from : 0;
    const prefixLimit = range ? Math.min(range.from, selection.main.from - offset) : Math.min(end, endAfter);
    while (from < prefixLimit && before.charCodeAt(from) === after.charCodeAt(from)) from++;
    while (end > Math.max(from, range?.to ?? 0) && endAfter > Math.max(from, range ? selection.main.to - offset : 0) && before.charCodeAt(end - 1) === after.charCodeAt(endAfter - 1)) { end--; endAfter--; }
    // Keep a replacement outside UTF-16 surrogate pairs, including similar emoji.
    if (from && /[\uDC00-\uDFFF]/.test(before[from] ?? after[from] ?? '')) from--;
    if (end < before.length && /[\uDC00-\uDFFF]/.test(before[end]!)) end++;
    if (endAfter < after.length && /[\uDC00-\uDFFF]/.test(after[endAfter]!)) endAfter++;
    this.applying = true;
    try {
      this.view.dispatch({ changes: { from: from + offset, to: end + offset, insert: after.slice(from, endAfter) }, selection,
        annotations: Transaction.userEvent.of(userEvent) });
    } finally { this.applying = false; }
    if (this.live && userEvent === 'input.type.compose') this.reveal = true;
    this.writeState();
  };

  private onInput = (event: Event) => {
    const input = event as InputEvent;
    const type = input.inputType;
    if (!input.isComposing) this.readInput(type?.startsWith('delete') ? 'delete.backward' : type === 'insertFromPaste' ? 'input.paste' : 'input.type');
    else if (this.live && this.input.scrollHeight > this.input.clientHeight) this.input.style.height = `${Math.min(this.input.scrollHeight, this.view.scrollDOM.clientHeight)}px`;
  };

  private readSelection = () => {
    if (this.composing || this.applying || this.bridgingDrag || this.input.value !== this.source()) return;
    const selection = this.selection();
    if (!selection.eq(this.view.state.selection)) this.view.dispatch({ selection, annotations: Transaction.addToHistory.of(false) });
  };

  private selectionChanged = (event: Event) => {
    if (this.input.ownerDocument.activeElement === this.input) {
      // A native widget has its own selection. CM's readonly DOM observer must
      // not reinterpret a stale document Selection as a new source selection.
      if (this.live) event.stopImmediatePropagation();
      this.readSelection();
    }
  };

  private blur = () => {
    // A pending composition is owned by the native host until compositionend.
    if (!this.composing && !this.relocating) this.readInput();
  };
  private focus = () => {
    this.focused = true;
    if (this.live && !this.composing) {
      const selection = this.input.ownerDocument.getSelection();
      if (selection?.anchorNode && this.view.contentDOM.contains(selection.anchorNode)) selection.removeAllRanges();
    }
  };
  private focusChanged = (event: FocusEvent) => { if (event.target !== this.input) this.focused = false; };
  private outerScroll = () => { if (this.live && !this.composing) this.measure(); };
  private nativeScroll = () => {
    if (!this.live || this.composing || this.applying) return;
    if (this.expectedScroll !== null && Math.abs(this.expectedScroll - this.input.scrollTop) < 1) { this.expectedScroll = null; return; }
    this.expectedScroll = null;
    const top = this.input.scrollTop;
    this.view.scrollDOM.scrollTop = top > 0 ? this.blockTop + top : Math.min(this.view.scrollDOM.scrollTop, this.blockTop);
    this.measure();
  };

  private projectedMouseDown = (event: MouseEvent) => {
    if (this.live && this.composing && event.target !== this.input) { event.preventDefault(); event.stopPropagation(); return; }
    if (this.live && !this.composing && event.button === 0 && event.target instanceof Element) {
      this.projectedPointer = !!event.target.closest('.cm-content') && !event.target.closest('button,a');
    }
    if (this.live && !this.composing && event.button === 0 && event.target === this.input) {
      this.dragAnchor = this.view.state.selection.main.anchor;
      queueMicrotask(() => { if (this.dragAnchor !== null && !this.bridgingDrag) { this.readSelection(); this.dragAnchor = this.view.state.selection.main.anchor; } });
      this.bridgingDrag = false;
    }
  };

  private dragSelection = (event: MouseEvent) => {
    if (!this.live || this.composing || this.dragAnchor === null || !(event.buttons & 1)) return;
    const rect = this.input.getBoundingClientRect();
    if (!this.bridgingDrag && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) return;
    const head = this.view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    if (head === null) return;
    this.bridgingDrag = true;
    event.preventDefault();
    this.view.dispatch({ selection: { anchor: this.dragAnchor, head }, annotations: Transaction.addToHistory.of(false) });
  };

  private endDrag = () => {
    this.dragAnchor = null;
    if (this.bridgingDrag) queueMicrotask(() => {
      this.bridgingDrag = false;
      if (this.input.isConnected) this.writeState();
    });
    if (this.projectedPointer) {
      this.projectedPointer = false;
      this.restoreProjectedFocus();
    }
  };

  private restoreProjectedFocus() {
    // Let CodeMirror finish its mouse selection, then return input/candidate
    // ownership to the same textarea. No contenteditable input is enabled.
    // CM finishes mouse selection on document.mouseup. A microtask here can
    // run before that listener and have its native focus immediately stolen.
    clearTimeout(this.focusAfterMouse);
    this.focusAfterMouse = setTimeout(() => {
      this.focusAfterMouse = undefined;
      if (this.input.isConnected && this.live && !this.composing) this.input.focus({ preventScroll: true });
    }, 0);
  }

  private startComposition = () => {
    const pendingCommit = this.ending !== undefined;
    clearTimeout(this.ending);
    this.ending = undefined;
    if (pendingCommit) this.composing = false;
    this.readInput(pendingCommit ? 'input.type.compose' : 'input.type');
    this.inputRange = { from: this.input.selectionStart, to: this.input.selectionEnd };
    this.composing = true;
  };

  private endComposition = () => {
    // Final input can follow compositionend. Flush before the panel resumes saving.
    clearTimeout(this.ending);
    this.ending = setTimeout(() => { this.ending = undefined; this.composing = false; this.readInput('input.type.compose'); }, 0);
  };

  private beforeInput = (event: InputEvent) => {
    if (this.composing) return;
    this.inputRange = { from: this.input.selectionStart, to: this.input.selectionEnd };
    if (!event.cancelable) return;
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault();
      this.inputRange = undefined;
      if (!this.view.state.readOnly) (event.inputType === 'historyUndo' ? undo : redo)(this.view);
    }
  };

  private keydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || this.composing) return;
    this.readSelection();
    if (this.live && !event.ctrlKey && !event.metaKey && ['PageUp', 'PageDown'].includes(event.key)) {
      this.movePage(event.key === 'PageUp' ? -1 : 1, event.shiftKey); event.preventDefault(); return;
    }
    if (this.live && !event.ctrlKey && !event.metaKey && /^Arrow(Up|Down|Left|Right)$/.test(event.key)) {
      const up = event.key === 'ArrowUp' || event.key === 'ArrowLeft', range = this.view.state.selection.main;
      if ((range.empty || event.shiftKey) && (up ? range.head === this.window.from && this.window.from > 0 : range.head === this.window.to && this.window.to < this.view.state.doc.length)) {
        const head = up ? this.window.from - 1 : this.window.to + 1;
        this.view.dispatch({ selection: { anchor: event.shiftKey ? range.anchor : head, head } });
        event.preventDefault(); return;
      }
    }
    if ((event.ctrlKey || event.metaKey || ['Enter', 'Tab', 'Backspace'].includes(event.key) || this.live && event.key === 'Delete') && runScopeHandlers(this.view, event, 'editor')) {
      event.preventDefault();
    }
  };

  private writeState() {
    const { input, view } = this;
    if (input.readOnly !== view.state.readOnly) input.readOnly = view.state.readOnly;
    const wrap = this.wrap() ? 'soft' : 'off';
    if (input.wrap !== wrap) input.wrap = wrap;
    if (this.composing || this.applying) return;
    const live = this.liveMode();
    let restoreScroll = false;
    if (this.live !== live) {
      const focused = input.ownerDocument.activeElement === input;
      if (live) this.sourceScroll = { top: input.scrollTop, left: input.scrollLeft };
      else restoreScroll = true;
      this.live = live;
      this.layoutKey = '';
      this.mount(live ? view.scrollDOM : view.dom);
      input.removeAttribute('style');
      // CM applies the new editor attributes after plugin updates. In a real
      // WebView the destination scroller is still hidden until then.
      if (focused) queueMicrotask(() => { if (input.isConnected && this.live === live) input.focus({ preventScroll: true }); });
      this.document = undefined;
    }
    const window = live ? liveInputRange(view.state) : { from: 0, to: view.state.doc.length };
    if (window.from !== this.window.from || window.to !== this.window.to) { this.window = window; this.document = undefined; }
    input.dataset.sourceFrom = String(window.from);
    input.dataset.sourceTo = String(window.to);
    if (live && this.document !== view.state.doc) input.style.height = '0px';
    const source = this.source();
    if (input.value !== source) { input.value = source; if (live) input.style.height = '0px'; }
    const range = view.state.selection.main, direction = range.anchor > range.head ? 'backward' : 'forward';
    if (input.selectionStart !== range.from - window.from || input.selectionEnd !== range.to - window.from || (range.from !== range.to && input.selectionDirection !== direction)) {
      input.setSelectionRange(range.from - window.from, range.to - window.from, direction);
    }
    if (restoreScroll) { input.scrollTop = this.sourceScroll.top; input.scrollLeft = this.sourceScroll.left; }
    if (live) this.measure();
  }

  mount(slot: HTMLElement) {
    if (this.input.parentElement === slot) return;
    const focused = this.focused || this.input.ownerDocument.activeElement === this.input;
    this.relocating = true;
    try { slot.append(this.input); } finally { this.relocating = false; }
    if (focused) queueMicrotask(() => { if (this.input.isConnected) this.input.focus({ preventScroll: true }); });
  }

  private measure() {
    this.view.requestMeasure({ key: this,
      read: view => {
        const slot = view.contentDOM.querySelector<HTMLElement>('.cm-native-live-slot');
        const style = getComputedStyle(this.input);
        const minimum = Math.ceil(parseFloat(style.lineHeight) || 27);
        const box = slot?.getBoundingClientRect(), pane = view.scrollDOM.getBoundingClientRect();
        const blockTop = box ? box.top - pane.top + view.scrollDOM.scrollTop : 0;
        // Once the whole block leaves the viewport, keep its host offscreen.
        // Pinning beyond the end of a short block would cover unrelated text.
        const offset = box ? Math.min(Math.max(0, pane.top - box.top), Math.max(0, box.height - minimum)) : 0;
        return { box, minimum, height: this.input.scrollHeight, key: `${this.input.clientWidth}:${style.font}:${this.input.wrap}`, blockTop, offset,
          left: box ? box.left - pane.left + view.scrollDOM.scrollLeft + 2 : 0,
          top: blockTop + offset, available: box ? Math.max(minimum, pane.bottom - Math.max(pane.top, box.top)) : minimum,
          width: box ? box.width - 4 : this.input.clientWidth };
      },
      write: value => {
        if (!this.live || this.composing) return;
        if (!value.box) return;
        const resized = parseFloat(this.input.style.width) !== value.width;
        Object.assign(this.input.style, { left: `${value.left}px`, top: `${value.top}px`, width: `${value.width}px` });
        if (resized || this.layoutKey !== value.key) { this.layoutKey = value.key; this.input.style.height = '0px'; this.measure(); return; }
        this.blockTop = value.blockTop;
        const height = `${Math.max(value.minimum, Math.min(value.height - value.offset, value.available))}px`;
        if (this.input.style.height !== height) { this.input.style.height = height; this.view.requestMeasure(); }
        const fullHeight = `${value.height}px`;
        if (this.view.dom.style.getPropertyValue('--native-live-height') !== fullHeight) { this.view.dom.style.setProperty('--native-live-height', fullHeight); this.view.requestMeasure(); }
        if (Math.abs(this.input.scrollTop - value.offset) >= 1) { this.expectedScroll = value.offset; this.input.scrollTop = value.offset; }
        if (this.reveal) { this.reveal = false; this.revealSelection(); }
      },
    });
  }

  scrollToSelection() { this.reveal = true; this.measure(); }

  update(update: ViewUpdate) {
    if (this.liveMode() && !this.applying && (update.selectionSet || update.transactions.some(transaction => transaction.scrollIntoView))) this.reveal = true;
    this.writeState();
    if (!this.live && !this.composing && !this.applying && update.transactions.some(transaction => transaction.scrollIntoView)) {
      // A mirror preserves textarea wrapping when revealing search/TOC targets.
      const mirror = document.createElement('div'), style = this.input.ownerDocument.defaultView!.getComputedStyle(this.input);
      for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break']) mirror.style.setProperty(property, style.getPropertyValue(property));
      Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', width: `${this.input.clientWidth}px`, whiteSpace: this.input.wrap === 'off' ? 'pre' : 'pre-wrap' });
      mirror.textContent = this.input.value.slice(0, update.state.selection.main.head);
      const caret = document.createElement('span'); caret.textContent = '\u200b'; mirror.append(caret);
      this.input.ownerDocument.body.append(mirror);
      const top = caret.offsetTop, lineHeight = parseFloat(style.lineHeight) || 24;
      if (top < this.input.scrollTop || top + lineHeight > this.input.scrollTop + this.input.clientHeight) this.input.scrollTop = Math.max(0, top - this.input.clientHeight / 2);
      if (this.input.wrap === 'off') this.input.scrollLeft = Math.max(0, caret.offsetLeft - this.input.clientWidth / 2);
      mirror.remove();
    }
  }

  private revealSelection() {
    const mirror = document.createElement('div'), style = getComputedStyle(this.input);
    for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing']) mirror.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', width: `${this.input.clientWidth}px` });
    const head = this.view.state.selection.main.head - this.window.from;
    mirror.append(document.createTextNode(this.input.value.slice(0, head)));
    const caret = document.createElement('span'); caret.textContent = '\u200b'; mirror.append(caret, document.createTextNode(this.input.value.slice(head)));
    this.input.ownerDocument.body.append(mirror);
    const rect = this.input.getBoundingClientRect(), pane = this.view.scrollDOM.getBoundingClientRect();
    const top = rect.top + caret.offsetTop - this.input.scrollTop, height = parseFloat(style.lineHeight) || 27;
    if (top < pane.top || top + height > pane.bottom) this.view.scrollDOM.scrollTop = this.blockTop + caret.offsetTop - this.view.scrollDOM.clientHeight / 2;
    if (this.input.wrap === 'off') this.input.scrollLeft = Math.max(0, caret.offsetLeft - this.input.clientWidth / 2);
    mirror.remove();
  }

  private movePage(direction: number, extend: boolean) {
    // A textarea can be taller than the viewport. Its native PageDown would
    // move by that entire height. Use the real text geometry and pane height.
    const mirror = document.createElement('div'), style = getComputedStyle(this.input), rect = this.input.getBoundingClientRect();
    for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing']) mirror.style.setProperty(property, style.getPropertyValue(property));
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', left: `${rect.left}px`, top: `${rect.top - this.input.scrollTop}px`, width: `${this.input.clientWidth}px` });
    const text = document.createTextNode(this.input.value + '\u200b'); mirror.append(text); this.input.ownerDocument.body.append(mirror);
    try {
      const range = document.createRange(), at = (offset: number) => { range.setStart(text, offset); range.setEnd(text, offset + 1); return range.getBoundingClientRect(); };
      const current = at(this.view.state.selection.main.head - this.window.from), y = current.top + direction * this.view.scrollDOM.clientHeight * .9;
      let head: number;
      const fullTop = rect.top - this.input.scrollTop;
      if (y < fullTop || y >= fullTop + this.input.scrollHeight) head = this.view.posAtCoords({ x: current.left, y }, false) ?? (direction < 0 ? 0 : this.view.state.doc.length);
      else {
        let low = 0, high = this.input.value.length;
        while (low < high) { const mid = (low + high) >>> 1; if (at(mid).bottom <= y) low = mid + 1; else high = mid; }
        const row = at(low).top;
        let best = low, distance = Infinity;
        for (let pos = low; pos <= this.input.value.length; pos++) {
          const box = at(pos); if (box.top > row + 1) break;
          const next = Math.abs(box.left - current.left); if (next < distance) { best = pos; distance = next; }
        }
        if (best > 0 && /[\uDC00-\uDFFF]/.test(this.input.value[best] ?? '')) best--;
        head = this.window.from + best;
      }
      this.view.dispatch({ selection: { anchor: extend ? this.view.state.selection.main.anchor : head, head } });
    } finally { mirror.remove(); }
  }

  destroy() {
    clearTimeout(this.ending);
    clearTimeout(this.focusAfterMouse);
    this.input.ownerDocument.removeEventListener('selectionchange', this.selectionChanged, true);
    this.input.ownerDocument.removeEventListener('focusin', this.focusChanged);
    this.input.ownerDocument.removeEventListener('mousemove', this.dragSelection);
    this.input.ownerDocument.removeEventListener('mouseup', this.endDrag);
    this.view.scrollDOM.removeEventListener('mousedown', this.projectedMouseDown, true);
    this.view.scrollDOM.removeEventListener('scroll', this.outerScroll);
    this.input.remove();
  }
}

export function nativeMarkdownInput(wrap: () => boolean = () => true, live: () => boolean = () => false, composing: () => boolean = () => false) {
  const host = ViewPlugin.define(view => new NativeMarkdownInput(view, wrap, live));
  class NativeSlot extends WidgetType {
    override eq(other: WidgetType) { return other instanceof NativeSlot; }
    toDOM() {
      const slot = document.createElement('div'); slot.className = 'cm-native-live-slot';
      return slot;
    }
    override ignoreEvent() { return true; }
  }
  const widget = new NativeSlot();
  // Block geometry must be part of editor state, rather than a viewport
  // decoration. The real textarea supplies its measured placeholder height, including
  // long wrapped paragraphs that CM would otherwise approximate with gaps.
  const projection = StateField.define<DecorationSet>({
    create: state => { if (!live()) return Decoration.none; const range = liveInputRange(state); return Decoration.set([Decoration.replace({ block: true, widget }).range(range.from, range.to)]); },
    update: (value, transaction) => {
      if (!live()) return Decoration.none;
      if (composing() || transaction.startState.doc === transaction.state.doc && !transaction.selection && !transaction.effects.length) return value.map(transaction.changes);
      const range = liveInputRange(transaction.state);
      return Decoration.set([Decoration.replace({ block: true, widget }).range(range.from, range.to)]);
    },
    provide: field => EditorView.decorations.from(field),
  });
  return [Prec.highest(EditorView.editable.of(false)), EditorView.contentAttributes.of(() => ({ 'aria-hidden': live() ? 'false' : 'true', role: live() ? 'presentation' : 'textbox' })),
    EditorView.scrollHandler.of((view, range) => {
      if (!live() || composing()) return false;
      const window = liveInputRange(view.state);
      if (range.head < window.from || range.head > window.to) return false;
      view.plugin(host)?.scrollToSelection(); return true;
    }),
    EditorView.editorAttributes.of(() => ({ class: live() ? 'cm-native-input cm-native-live' : 'cm-native-input' })), host, projection];
}
