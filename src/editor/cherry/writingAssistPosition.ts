import type { EditorView } from '@codemirror/view';
import { fullNativeMarkdownElement, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import { withNativeTextGeometry } from '../nativeMarkdownNavigation';

export function placeWritingAssist(editor: EditorView, layer: HTMLElement, popup: HTMLElement, from: number, toolbar: boolean) {
  const input = nativeMarkdownElement(editor);
  const offset = input ? from - nativeInputOffset(input) : -1;
  const anchor = input && offset >= 0 && offset <= input.value.length
    ? withNativeTextGeometry(input, at => at(offset, offset + 1))
    : editor.coordsAtPos(from, 1);
  if (!anchor) return false;
  const rect = layer.getBoundingClientRect(), scroller = (fullNativeMarkdownElement(editor) ?? editor.scrollDOM).getBoundingClientRect();
  const win = layer.ownerDocument.defaultView!;
  const left = Math.max(rect.left, scroller.left, 0), right = Math.min(rect.right, scroller.right, win.innerWidth);
  const top = Math.max(rect.top, scroller.top, 0), bottom = Math.min(rect.bottom, scroller.bottom, win.innerHeight);
  if (right - left < (toolbar ? 100 : 96) || anchor.top < top || anchor.bottom > bottom || anchor.left >= right) return false;
  const place = (x: number, y: number) => {
    popup.style.left = `${Math.max(left, Math.min(right - popup.offsetWidth, x)) - rect.left}px`;
    popup.style.top = `${y - rect.top}px`;
  };
  popup.style.maxWidth = `${right - left}px`;
  if (toolbar) {
    const lineHeight = parseFloat(win.getComputedStyle(input ?? editor.scrollDOM).lineHeight) || 26;
    const y = (anchor.top + anchor.bottom - lineHeight) / 2;
    if (y + lineHeight > bottom) return false;
    popup.style.setProperty('--assist-available', `${right - left}px`);
    popup.style.height = `${lineHeight}px`;
    popup.hidden = false;
    place(anchor.left + 60, Math.max(top, y));
  } else {
    const gap = 5, below = bottom - anchor.bottom - gap, above = anchor.top - top - gap;
    if (Math.max(above, below) < 42) return false;
    popup.hidden = false;
    const opensAbove = below < Math.min(popup.scrollHeight + 2, 500) && above > below;
    popup.style.maxHeight = `${Math.min(500, opensAbove ? above : below)}px`;
    place(anchor.left + gap, opensAbove ? anchor.top - gap - popup.offsetHeight : anchor.bottom + gap);
  }
  return true;
}
