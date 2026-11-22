import type { EditorView } from '@codemirror/view';
import { fullNativeMarkdownElement, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import { nativeViewportPosition, withNativeTextGeometry } from '../nativeMarkdownNavigation';

export function paragraphPointerPosition(editor: EditorView, event: Pick<PointerEvent, 'clientX' | 'clientY'> & { target: EventTarget | null }) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !editor.dom.contains(target)) return null;
  if (target instanceof HTMLTextAreaElement && target === nativeMarkdownElement(editor)) {
    const { position, inset } = nativeViewportPosition(target, event.clientY);
    return position < target.value.length && inset >= -1 ? nativeInputOffset(target) + position : null;
  }
  if (!target.closest('.cm-line')) return null;
  return editor.posAtCoords({ x: event.clientX, y: event.clientY });
}

const handleSize = 28;
export const paragraphMenuWidth = 194;
export const paragraphMenuGap = 6;

export function paragraphHandlePosition(editor: EditorView, host: HTMLElement, position: number) {
  const input = nativeMarkdownElement(editor);
  const local = position - (input ? nativeInputOffset(input) : 0);
  const anchor =
    input && local >= 0 && local < input.value.length
      ? withNativeTextGeometry(input, (at) => at(local, local + 1))
      : editor.coordsAtPos(position, 1);
  const pane = host.getBoundingClientRect();
  const viewport = (fullNativeMarkdownElement(editor) ?? editor.scrollDOM).getBoundingClientRect();
  const top = Math.max(pane.top, viewport.top),
    bottom = Math.min(pane.bottom, viewport.bottom);
  const left = Math.max(pane.left, viewport.left),
    right = Math.min(pane.right, viewport.right);
  if (!anchor || anchor.top < top || anchor.bottom > bottom || bottom - top < handleSize || right - left < handleSize)
    return null;
  // Keep the line number visible; the fold-arrow lane is empty on ordinary paragraphs.
  const lineNumbers = editor.dom.querySelector('.cm-lineNumbers')?.getBoundingClientRect();
  const gutterRight = lineNumbers && lineNumbers.width > 0 ? lineNumbers.left : right;
  return {
    x:
      Math.max(
        left,
        Math.min(Math.max(left, gutterRight - handleSize), right - handleSize, anchor.left - handleSize - 2),
      ) - pane.left,
    y: Math.max(top, Math.min(bottom - handleSize, (anchor.top + anchor.bottom - handleSize) / 2)) - pane.top,
    width: right - pane.left,
    height: bottom - pane.top,
  };
}

export function paragraphDropLine(editor: EditorView, host: HTMLElement, position: number, after: boolean) {
  const input = nativeMarkdownElement(editor);
  const local = position - (input ? nativeInputOffset(input) : 0);
  const anchor = input && local >= 0 && local <= input.value.length
    ? withNativeTextGeometry(input, at => at(local, local))
    : editor.coordsAtPos(position, after ? -1 : 1);
  const pane = host.getBoundingClientRect();
  const viewport = (fullNativeMarkdownElement(editor) ?? editor.scrollDOM).getBoundingClientRect();
  if (!anchor) return null;
  const y = after ? anchor.bottom : anchor.top;
  const left = Math.max(pane.left, viewport.left), right = Math.min(pane.right, viewport.right);
  return y >= Math.max(pane.top, viewport.top) && y <= Math.min(pane.bottom, viewport.bottom) && right > left
    ? { x: left - pane.left, y: y - pane.top, width: right - left } : null;
}
