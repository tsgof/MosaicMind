import type { EditorView } from '@codemirror/view';

export function nativeMarkdownElement(view: EditorView) {
  return view.dom.querySelector<HTMLTextAreaElement>('.markdown-native-input');
}

export function focusMarkdownInput(view: EditorView) {
  const input = nativeMarkdownElement(view);
  if (input) input.focus({ preventScroll: true }); else view.focus();
}

/** The native textarea may own only the active block inside CM's scroller. */
export function fullNativeMarkdownElement(view: EditorView) {
  return view.dom.classList.contains('cm-native-live') ? null : nativeMarkdownElement(view);
}

export function nativeInputOffset(input: HTMLTextAreaElement) {
  return Number(input.dataset.sourceFrom ?? 0);
}
