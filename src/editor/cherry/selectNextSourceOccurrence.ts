import { foldedRanges, unfoldEffect } from '@codemirror/language';
import { selectNextOccurrence } from '@codemirror/search';
import type { EditorView } from '@codemirror/view';

export function selectNextSourceOccurrence(view: EditorView): boolean {
  const state = view.state;
  selectNextOccurrence({ state, dispatch: transaction => {
    const reveal = new Map<number, ReturnType<typeof unfoldEffect.of>>();
    for (const { from, to } of transaction.newSelection.ranges) {
      foldedRanges(state).between(from, to, (start, end) => {
        if (from < end && start < to) reveal.set(start, unfoldEffect.of({ from: start, to: end }));
      });
    }
    if (reveal.size) view.dispatch({ selection: transaction.newSelection, effects: [...transaction.effects, ...reveal.values()] });
    else view.dispatch(transaction);
  } });
  // Keep the chord in the editor even when no further match exists.
  return true;
}
