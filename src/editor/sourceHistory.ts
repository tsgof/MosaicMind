import { StateEffect, StateField } from '@codemirror/state';
import { invertedEffects } from '@codemirror/commands';
import type { MarkdownContent } from '../domain/noteContent';
import { applySourceChanges } from './sourceChanges';

export function sourceHistory(content: MarkdownContent) {
  // History only needs original line separators. Character content is already in CodeMirror's
  // changes; retaining a whole source string for every keystroke would multiply memory use.
  const separators = (text: string): readonly string[] => text.match(/\r\n|\r|\n/g) ?? [];
  const extraOffsets = (values: readonly string[]) => {
    const offsets = [0];
    for (const value of values) offsets.push(offsets.at(-1)! + value.length - 1);
    return offsets;
  };
  const restoreBreaks = StateEffect.define<readonly string[]>();
  const restoredBreaks = (transaction: { effects: readonly StateEffect<unknown>[] }) =>
    [...transaction.effects].reverse().find(effect => effect.is(restoreBreaks));
  const source: StateField<string> = StateField.define<string>({
    create: () => content.source,
    update(previous, transaction) {
      // Grouped history carries inverse effects newest first; the last one is the group's origin.
      const restored = restoredBreaks(transaction);
      if (restored) {
        let index = 0;
        return transaction.newDoc.toString().replace(/\n/g, () => restored.value[index++] ?? '\n');
      }
      return transaction.docChanged ? applySourceChanges(previous, transaction.startState.doc, transaction.changes, content.textFormat.eol, transaction.startState.field(breakIndex)) : previous;
    },
  });
  const breaks: StateField<readonly string[]> = StateField.define<readonly string[]>({
    create: () => separators(content.source),
    update(previous, transaction) {
      const restored = restoredBreaks(transaction);
      if (restored) return restored.value;
      let changedBreaks = false;
      transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
        if (inserted.lines > 1 || transaction.startState.doc.slice(from, to).lines > 1) changedBreaks = true;
      });
      return changedBreaks ? separators(transaction.state.field(source)) : previous;
    },
  });
  // Reuse the sparse line index on ordinary keystrokes. Source concatenation and
  // the textarea still carry O(n) costs; this removes only the repeated CRLF scan.
  const breakIndex: StateField<readonly number[]> = StateField.define<readonly number[]>({
    create: () => extraOffsets(separators(content.source)),
    update(previous, transaction) {
      return transaction.state.field(breaks) === transaction.startState.field(breaks) ? previous : extraOffsets(transaction.state.field(breaks));
    },
  });
  return { source, extensions: [source, breaks, breakIndex, invertedEffects.of(transaction => transaction.docChanged ? [restoreBreaks.of(transaction.startState.field(breaks))] : [])] };
}
