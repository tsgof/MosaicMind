import { EditorSelection, type StateEffect } from '@codemirror/state';
import { EditorView, getDialog, showDialog } from '@codemirror/view';
import { focusMarkdownInput, nativeMarkdownElement, fullNativeMarkdownElement } from '../markdownInputFocus';
import './sourceGoToLine.css';

const open = new WeakMap<EditorView, StateEffect<unknown>>();

export function closeSourceGoToLine(view: EditorView) {
  const close = open.get(view);
  if (!close) return;
  open.delete(view);
  view.dispatch({ effects: close });
}

export function sourceGoToLine(view: EditorView, current: () => boolean) {
  const focused = view.dom.ownerDocument.activeElement;
  if (!current() || focused !== view.contentDOM && focused !== nativeMarkdownElement(view)) return false;
  if (open.has(view)) {
    getDialog(view, 'cm-goto-line')?.dom.querySelector<HTMLInputElement>('input[name="line"]')?.select();
    return true;
  }
  const { doc, selection } = view.state;
  const origin = doc.lineAt(selection.main.head).number;
  const { close, result } = showDialog(view, {
    class: 'cm-goto-line', label: '跳转到行', input: { type: 'text', name: 'line', value: String(origin) },
    focus: true, submitLabel: '跳转',
  });
  open.set(view, close);
  getDialog(view, 'cm-goto-line')?.dom.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) event.stopPropagation();
  }, { capture: true });
  void result.then(form => {
    if (open.get(view) !== close) return;
    closeSourceGoToLine(view);
    if (!current()) return;
    const { activeElement, body } = view.dom.ownerDocument;
    const restoreFocus = activeElement === view.contentDOM || activeElement === body;
    const field = form?.elements.namedItem('line');
    // CodeMirror search (MIT): absolute, relative, percentage and optional zero-based offset.
    const match = field instanceof HTMLInputElement && /^([+-])?(\d+)?(:\d+)?(%)?$/.exec(field.value);
    if (match && view.state.doc === doc) {
      const [, sign, number, column, percent] = match;
      const value = Number(number);
      const delta = sign === '-' ? -value : value;
      const line = !number ? origin : percent ? Math.round((sign ? origin : 0) + doc.lines * delta / 100) : sign ? origin + delta : value;
      if (!Number.isNaN(line)) {
        const target = doc.line(Math.max(1, Math.min(doc.lines, line)));
        const head = target.from + Math.min(target.length, Number(column?.slice(1) ?? 0));
        view.dispatch({ selection: EditorSelection.cursor(head), scrollIntoView: !!fullNativeMarkdownElement(view),
          effects: fullNativeMarkdownElement(view) ? [] : EditorView.scrollIntoView(head, { y: 'center' }) });
      }
    }
    if (restoreFocus) focusMarkdownInput(view);
  });
  return true;
}
