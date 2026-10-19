import { redo, undo } from '@codemirror/commands';
import { EditorSelection, Prec, Transaction } from '@codemirror/state';
import { EditorView, runScopeHandlers, ViewPlugin, type ViewUpdate } from '@codemirror/view';

// WebView2 149 can drop alternate IME commits before sending any DOM input event
// (https://github.com/MicrosoftEdge/WebView2Feedback/issues/5625). A textarea
// avoids that native input path; CodeMirror still owns commands, source and history.
export function needsNativeMarkdownInput(mode: 'auto' | 'standard' | 'compatible', desktop: boolean, userAgent: string) {
  return mode === 'compatible' || (mode === 'auto' && desktop && /Windows/.test(userAgent) && /Edg\/149\./.test(userAgent));
}

export function nativeMarkdownElement(view: EditorView) {
  return view.dom.querySelector<HTMLTextAreaElement>('.markdown-native-input');
}

export function focusMarkdownInput(view: EditorView) {
  const input = nativeMarkdownElement(view);
  if (input) input.focus({ preventScroll: true }); else view.focus();
}

class NativeMarkdownInput {
  readonly input: HTMLTextAreaElement;
  private composing = false;
  private ending: ReturnType<typeof setTimeout> | undefined;
  private applying = false;
  private inputRange: { from: number; to: number } | undefined;
  private document: EditorView['state']['doc'] | undefined;
  private text = '';

  private source() {
    if (this.document !== this.view.state.doc) { this.document = this.view.state.doc; this.text = this.document.toString(); }
    return this.text;
  }

  constructor(private view: EditorView, private wrap: () => boolean) {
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
    input.ownerDocument.addEventListener('selectionchange', this.selectionChanged);
    view.dom.append(input);
    this.writeState();
  }

  private selection() {
    const { selectionStart: from, selectionEnd: to, selectionDirection } = this.input;
    return EditorSelection.single(selectionDirection === 'backward' ? to : from, selectionDirection === 'backward' ? from : to);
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
      const start = Math.min(range.from, selection.main.from);
      const finish = Math.max(range.to, before.length - (after.length - selection.main.to));
      const finishAfter = finish + after.length - before.length;
      // Native selection bounds give a local candidate. Verify both untouched
      // sides with the engine's string comparison, then retain the exact diff fallback.
      if (finishAfter >= start && before.slice(0, start) === after.slice(0, start) && before.slice(finish) === after.slice(finishAfter)) {
        from = start; end = finish; endAfter = finishAfter;
      }
    }
    // Identical text around the cursor makes a plain string diff ambiguous.
    // Bound it by the native selection so original mixed EOLs stay in place.
    const prefixLimit = range ? Math.min(range.from, selection.main.from) : Math.min(end, endAfter);
    while (from < prefixLimit && before.charCodeAt(from) === after.charCodeAt(from)) from++;
    while (end > Math.max(from, range?.to ?? 0) && endAfter > Math.max(from, range ? selection.main.to : 0) && before.charCodeAt(end - 1) === after.charCodeAt(endAfter - 1)) { end--; endAfter--; }
    // Keep a replacement outside UTF-16 surrogate pairs, including similar emoji.
    if (from && /[\uDC00-\uDFFF]/.test(before[from] ?? after[from] ?? '')) from--;
    if (end < before.length && /[\uDC00-\uDFFF]/.test(before[end]!)) end++;
    if (endAfter < after.length && /[\uDC00-\uDFFF]/.test(after[endAfter]!)) endAfter++;
    this.applying = true;
    try {
      this.view.dispatch({ changes: { from, to: end, insert: after.slice(from, endAfter) }, selection,
        annotations: Transaction.userEvent.of(userEvent) });
    } finally { this.applying = false; }
  };

  private onInput = (event: Event) => {
    const input = event as InputEvent;
    const type = input.inputType;
    if (!input.isComposing) this.readInput(type?.startsWith('delete') ? 'delete.backward' : type === 'insertFromPaste' ? 'input.paste' : 'input.type');
  };

  private readSelection = () => {
    if (this.composing || this.applying || this.input.value !== this.source()) return;
    const selection = this.selection();
    if (!selection.eq(this.view.state.selection)) this.view.dispatch({ selection, annotations: Transaction.addToHistory.of(false) });
  };

  private selectionChanged = () => {
    if (this.input.ownerDocument.activeElement === this.input) this.readSelection();
  };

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
    // Native navigation uses textarea geometry. Editing shortcuts use the same
    // Markdown/history keymaps as the standard editor, including list Enter/Tab.
    if ((event.ctrlKey || event.metaKey || ['Enter', 'Tab', 'Backspace'].includes(event.key)) && runScopeHandlers(this.view, event, 'editor')) {
      event.preventDefault();
    }
  };

  private writeState() {
    const { input, view } = this;
    if (input.readOnly !== view.state.readOnly) input.readOnly = view.state.readOnly;
    const wrap = this.wrap() ? 'soft' : 'off';
    if (input.wrap !== wrap) input.wrap = wrap;
    if (this.composing || this.applying) return;
    const source = this.source();
    if (input.value !== source) input.value = source;
    const range = view.state.selection.main, direction = range.anchor > range.head ? 'backward' : 'forward';
    if (input.selectionStart !== range.from || input.selectionEnd !== range.to || (range.from !== range.to && input.selectionDirection !== direction)) {
      input.setSelectionRange(range.from, range.to, direction);
    }
  }

  update(update: ViewUpdate) {
    this.writeState();
    if (!this.composing && !this.applying && update.transactions.some(transaction => transaction.scrollIntoView)) {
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

  destroy() {
    clearTimeout(this.ending);
    this.input.ownerDocument.removeEventListener('selectionchange', this.selectionChanged);
    this.input.remove();
  }
}

export function nativeMarkdownInput(wrap: () => boolean = () => true) {
  return [Prec.highest(EditorView.editable.of(false)), EditorView.contentAttributes.of({ 'aria-hidden': 'true' }),
    EditorView.editorAttributes.of({ class: 'cm-native-input' }), ViewPlugin.define(view => new NativeMarkdownInput(view, wrap))];
}
