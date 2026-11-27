import { foldedRanges, unfoldEffect } from '@codemirror/language';
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

export const splitLineCursorsKey = 'Mod-Shift-l';

// Cherry Markdown 0.11.13 Editor.js (Apache-2.0): both endpoint lines count.
export function splitLineCursors(view: EditorView): boolean {
  const { state } = view;
  const cursors = [];
  const reveal = new Map<number, { from: number; to: number }>();
  let visited = 0;
  for (const range of state.selection.ranges) {
    const first = Math.max(visited + 1, state.doc.lineAt(range.from).number);
    const last = state.doc.lineAt(range.to).number;
    if (first > last) continue;
    for (let number = first; number <= last; number++) cursors.push(EditorSelection.cursor(state.doc.line(number).to));
    foldedRanges(state).between(state.doc.line(first).to, state.doc.line(last).to, (from, to) => {
      if (state.doc.lineAt(from).number < last) reveal.set(from, { from, to });
    });
    visited = last;
  }
  if (!cursors.length) return false;
  view.dispatch({ selection: EditorSelection.create(cursors), effects: [...reveal.values()].map(range => unfoldEffect.of(range)) });
  return true;
}
