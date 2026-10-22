import type { EditorView } from '@codemirror/view';

export function nativeMarkdownElement(view: EditorView) {
  return view.dom.querySelector<HTMLTextAreaElement>('.markdown-native-input');
}

export function focusMarkdownInput(view: EditorView) {
  const input = nativeMarkdownElement(view);
  if (input) input.focus({ preventScroll: true }); else view.focus();
}
