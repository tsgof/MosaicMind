import { describe, expect, it } from 'vitest';
import { EditorState, Transaction } from '@codemirror/state';
import { history, undo, redo, isolateHistory } from '@codemirror/commands';
import { markdownContent } from '../domain/noteContent';
import { sourceHistory } from './sourceHistory';
import { markdownSources } from '../test/fixtures/noteFidelity';

describe('CodeMirror source fidelity and history', () => {
  it('reuses original separator metadata across edits before CRLFs and rebuilds it only for changed line structure', () => {
    const original = '\uFEFF长段 🧩 e\u0301\r\n第二\n第三\r\n';
    const tracked = sourceHistory(markdownContent(original));
    let state = EditorState.create({ doc: original, extensions: [tracked.extensions, history()] });
    const target = { get state() { return state; }, dispatch(transaction: Transaction) { state = transaction.state; } };
    for (let n = 0; n < 20; n++) state = state.update({ changes: { from: 1, insert: '中文' }, annotations: Transaction.userEvent.of('input.type') }).state;
    expect(state.field(tracked.source)).toBe('\uFEFF' + '中文'.repeat(20) + original.slice(1));
    const end = state.doc.length;
    state = state.update({ changes: [{ from: 1, insert: '\n' }, { from: end - 3, to: end - 2, insert: 'e\u0301\n新' }], annotations: isolateHistory.of('full') }).state;
    const edited = state.field(tracked.source); expect(edited).toContain('\r\n');
    undo(target); expect(state.field(tracked.source)).toBe('\uFEFF' + '中文'.repeat(20) + original.slice(1));
    undo(target); expect(state.field(tracked.source)).toBe(original);
    redo(target); redo(target); expect(state.field(tracked.source)).toBe(edited);
  });
  it('maps sparse CRLF boundaries across multiple edits without changing lone CR or FEFF', () => {
    const original = '\uFEFF甲\r\n🧩\r乙\n尾  \r\n';
    const source = sourceHistory(markdownContent(original));
    const state = EditorState.create({ doc: original, extensions: [source.extensions] });
    const next = state.update({ changes: [{ from: 2, to: 3, insert: '\n新\n' }, { from: 8, to: 9, insert: 'e\u0301' }] }).state;
    expect(next.field(source.source)).toBe('\uFEFF甲\r\n新\r\n🧩\r乙\ne\u0301  \r\n');
  });
  it.each(markdownSources)('retains exact full source through edits and grouped undo/redo: %j', original => {
    const source = sourceHistory(markdownContent(original));
    let state = EditorState.create({ doc: original, extensions: [history(), source.extensions] });
    const target = { get state() { return state; }, dispatch(transaction: Transaction) { state = transaction.state; } };
    expect(state.field(source.source)).toBe(original);
    state = state.update({ changes: { from: state.doc.length, insert: '中文 🧩' }, annotations: Transaction.userEvent.of('input.type') }).state;
    state = state.update({ changes: { from: state.doc.length, insert: '追加' }, annotations: Transaction.userEvent.of('input.type') }).state;
    const edited = original + '中文 🧩追加';
    expect(state.field(source.source)).toBe(edited);
    expect(undo(target)).toBe(true);
    expect(state.field(source.source)).toBe(original);
    expect(redo(target)).toBe(true);
    expect(state.field(source.source)).toBe(edited);
    // Remove/reinsert a mixed-EOL range. Undo must restore the original individual line endings.
    state = state.update({ changes: { from: 0, to: state.doc.length, insert: '替换\n\n' }, annotations: isolateHistory.of('full') }).state;
    expect(undo(target)).toBe(true);
    expect(state.field(source.source)).toBe(edited);
    expect(state.doc.toString()).toBe(edited.replace(/\r\n?|\n/g, '\n'));
  });
});
