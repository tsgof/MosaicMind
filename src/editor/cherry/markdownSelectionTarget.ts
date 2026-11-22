import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { fullNativeMarkdownElement, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import { withNativeTextGeometry } from '../nativeMarkdownNavigation';

export const selectionChangedEvent = 'markdown-selection-toolbar-change';

const nonProse = new Set(['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock', 'HTMLTag', 'Comment', 'ProcessingInstruction',
  'Link', 'Autolink', 'LinkReference', 'Image', 'TableDelimiter', 'TaskMarker']);

export function proseSelection(state: EditorState) {
  const range = state.selection.main;
  if (state.readOnly || state.selection.ranges.length !== 1 || range.empty || range.to > state.doc.lineAt(range.from).to || !state.sliceDoc(range.from, range.to).trim()) return null;
  const tree = ensureSyntaxTree(state, range.to, 25);
  if (!tree) return null;
  let allowed = true;
  tree.iterate({ from: range.from, to: range.to, enter(node) {
    if (node.from >= range.to || node.to <= range.from || !allowed) return false;
    if (nonProse.has(node.name)) { allowed = false; return false; }
  } });
  return allowed ? range : null;
}

const gap = 6, height = 40, width = 168;

export function selectionToolbarPosition(view: EditorView, host: HTMLElement) {
  const range = view.state.selection.main, input = nativeMarkdownElement(view);
  const start = input ? null : view.coordsAtPos(range.from, 1);
  const end = input ? null : view.coordsAtPos(range.to, -1);
  const offset = input ? nativeInputOffset(input) : 0;
  const bounds = input && offset + input.selectionStart === range.from && offset + input.selectionEnd === range.to
    ? withNativeTextGeometry(input, selected => selected(range.from - offset, range.to - offset))
    : start && end && { top: Math.min(start.top, end.top), bottom: Math.max(start.bottom, end.bottom), left: Math.min(start.left, end.left), right: Math.max(start.right, end.right) };
  if (!bounds) return null;
  const rect = host.getBoundingClientRect(), editor = (fullNativeMarkdownElement(view) ?? view.scrollDOM).getBoundingClientRect();
  const win = host.ownerDocument.defaultView;
  if (!win) return null;
  const left = Math.max(rect.left, editor.left, 0), right = Math.min(rect.right, editor.right, win.innerWidth);
  const top = Math.max(rect.top, editor.top, 0), bottom = Math.min(rect.bottom, editor.bottom, win.innerHeight);
  if (bounds.top < top || bounds.bottom > bottom || bounds.right <= left || bounds.left >= right || right - left < width + gap * 2) return null;
  let y = bounds.top - height - gap;
  if (y < top + gap) y = bounds.bottom + gap;
  if (y + height > bottom - gap) return null;
  const middle = (Math.max(bounds.left, left) + Math.min(bounds.right, right)) / 2;
  return { top: y - rect.top, left: Math.max(left + gap, Math.min(right - width - gap, middle - width / 2)) - rect.left, width, height };
}
