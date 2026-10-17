import { StateEffect, StateField } from '@codemirror/state';
import { invertedEffects } from '@codemirror/commands';
import type { MarkdownContent } from '../domain/noteContent';
import { applySourceChanges } from './sourceChanges';

export function sourceHistory(content: MarkdownContent) {
  // History only needs original line separators. Character content is already in CodeMirror's
  // changes; retaining a whole source string for every keystroke would multiply memory use.
  const separators = (text: string): readonly string[] => text.match(/\r\n|\r|\n/g) ?? [];
  const restoreBreaks = StateEffect.define<readonly string[]>();
  const restoredBreaks = (transaction: { effects: readonly StateEffect<unknown>[] }) =>
    [...transaction.effects].reverse().find(effect => effect.is(restoreBreaks));
  const source = StateField.define<string>({
    create: () => content.source,
    update(previous, transaction) {
      // Grouped history carries inverse effects newest first; the last one is the group's origin.
      const restored = restoredBreaks(transaction);
      if (restored) {
        let index = 0;
        return transaction.newDoc.toString().replace(/\n/g, () => restored.value[index++] ?? '\n');
      }
      return transaction.docChanged ? applySourceChanges(previous, transaction.startState.doc, transaction.changes, content.textFormat.eol) : previous;
    },
  });
  const breaks = StateField.define<readonly string[]>({
    create: () => separators(content.source),
    update(previous, transaction) {
      const restored = restoredBreaks(transaction);
      if (restored) return restored.value;
      let changedBreaks = false;
      transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
        if (inserted.lines > 1 || transaction.startState.doc.lineAt(from).number !== transaction.startState.doc.lineAt(to).number) changedBreaks = true;
      });
      return changedBreaks ? separators(transaction.state.field(source)) : previous;
    },
  });
  return { source, extensions: [source, breaks, invertedEffects.of(transaction => transaction.docChanged ? [restoreBreaks.of(transaction.startState.field(breaks))] : [])] };
}
