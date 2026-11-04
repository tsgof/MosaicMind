import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type StateCommand, type Transaction } from '@codemirror/state';
import { history, undo, redo, indentMore, indentLess, insertNewlineAndIndent, isolateHistory } from '@codemirror/commands';
import { markdown, markdownLanguage, insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { insertBracket } from '@codemirror/autocomplete';
import { markdownContent } from '../domain/noteContent';
import { markdownCommand, markdownTab, formatActions } from './markdownCommands';
import { sourceHistory } from './sourceHistory';

function editor(original: string, anchor = 0, head = anchor) {
  const content = { ...markdownContent(original), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
  const source = sourceHistory(content);
  let state = EditorState.create({ doc: original, selection: EditorSelection.single(anchor, head), extensions: [history(), source.extensions, markdown({ base: markdownLanguage }), EditorState.allowMultipleSelections.of(true)] });
  const target = { get state() { return state; }, dispatch(transaction: Transaction) { state = transaction.state; } };
  return { target, source: () => state.field(source.source), content, command: (command: StateCommand) => command(target),
    select: (ranges: [number, number][]) => { state = state.update({ selection: EditorSelection.create(ranges.map(([a, h]) => EditorSelection.range(a, h))) }).state; } };
}
describe('Tab list demote and promote', () => {
  const demote = { onList: 'demote' as const, unit: '  ' };
  it('demotes list rows, deepens quotes and indents plain rows in one undo step', () => {
    const original = '- 甲\n> 引用\n段落\n';
    const e = editor(original); e.select([[2, 2], [6, 6], [10, 10]]);
    expect(e.command(markdownTab(false, () => demote))).toBe(true);
    expect(e.source()).toBe('  - 甲\n> > 引用\n  段落\n');
    e.command(undo); expect(e.source()).toBe(original);
  });
  it('promotes list rows, flattens one quote level and outdents plain rows', () => {
    const original = '  - 甲\n> > 引用\n  段落\n';
    const e = editor(original); e.select([[4, 4], [9, 9], [15, 15]]);
    expect(e.command(markdownTab(true, () => demote))).toBe(true);
    expect(e.source()).toBe('- 甲\n> 引用\n段落\n');
    e.command(undo); expect(e.source()).toBe(original);
  });
  it('keeps fenced code on plain indentation and consumes an empty promote', () => {
    const e = editor('```\n> 甲\n```\n'); e.select([[5, 5]]);
    e.command(markdownTab(false, () => demote));
    expect(e.source()).toBe('```\n  > 甲\n```\n');
    const f = editor('段落\n'); f.select([[2, 2]]);
    expect(f.command(markdownTab(true, () => demote))).toBe(true);
    expect(f.source()).toBe('段落\n');
  });
  it('delegates to plain indent and outdent when tabOnList is indent', () => {
    const e = editor('- 甲\n'); e.select([[2, 2]]);
    e.command(markdownTab(false, () => ({ onList: 'indent', unit: '    ' })));
    expect(e.source()).toBe('  - 甲\n');
    e.command(markdownTab(true, () => ({ onList: 'indent', unit: '    ' })));
    expect(e.source()).toBe('- 甲\n');
  });
});
describe('local Markdown commands and complete source fidelity', () => {
  it.each([
    ['bold', '**正文**'], ['italic', '*正文*'], ['strike', '~~正文~~'], ['inlineCode', '`正文`'], ['link', '[正文](https://example.com)'],
  ] as const)('%s preserves reverse selection, exact EOLs and one-step undo/redo', (id, wrapped) => {
    const original = '首行  \r\n正文\n尾部 🧩 e\u0301  \r\n';
    const editor = editorFor(original, 7, 5);
    const before = editor.target.state.selection.toJSON();
    let changes = 0;
    const dispatch = editor.target.dispatch.bind(editor.target);
    editor.target.dispatch = transaction => { changes = 0; transaction.changes.iterChanges(() => changes++); dispatch(transaction); };
    editor.command(markdownCommand(id));
    const expected = original.replace('正文', wrapped);
    expect(editor.source()).toBe(expected);
    expect(changes).toBe(2);
    expect(editor.target.state.selection.main.anchor).toBeGreaterThan(editor.target.state.selection.main.head);
    editor.command(undo); expect(editor.source()).toBe(original); expect(editor.target.state.selection.toJSON()).toEqual(before);
    editor.command(redo); expect(editor.source()).toBe(expected);
    expect(editor.content.textFormat).toEqual({ encoding: 'utf-8', bom: true, eol: 'crlf' });
  });
  it('formats every cursor without replacing unrelated text and restores multi-selections', () => {
    const e = editor('one 中 two 🧩 e\u0301\r\n'); e.select([[3, 0], [6, 9]]);
    const selection = e.target.state.selection.toJSON();
    e.command(markdownCommand('bold'));
    expect(e.source()).toBe('**one** 中 **two** 🧩 e\u0301\r\n');
    expect(e.target.state.selection.ranges.map(r => e.target.state.sliceDoc(r.from, r.to))).toEqual(['one', 'two']);
    e.command(undo); expect(e.source()).toBe('one 中 two 🧩 e\u0301\r\n'); expect(e.target.state.selection.toJSON()).toEqual(selection);
  });
  it('inserts an editable placeholder at an empty selection', () => {
    const e = editor('首尾', 1); e.command(markdownCommand('bold'));
    expect(e.source()).toBe('首**文字**尾'); expect(e.target.state.sliceDoc(e.target.state.selection.main.from, e.target.state.selection.main.to)).toBe('文字');
    e.command(markdownCommand('bold')); expect(e.source()).toBe('首文字尾');
  });
  it.each([[0, 8], [8, 0]])('unwraps selected delimiters without negative or reversed offsets: %j', (anchor, head) => {
    const e = editor('**text**', anchor, head); e.command(markdownCommand('bold'));
    expect(e.source()).toBe('text'); expect(e.target.state.sliceDoc(e.target.state.selection.main.from, e.target.state.selection.main.to)).toBe('text');
    expect(e.target.state.selection.main.anchor > e.target.state.selection.main.head).toBe(anchor > head);
    e.command(undo); expect(e.source()).toBe('**text**');
  });
  it.each(['`tick`', 'a``b', ' value ', '🧩 e\u0301'])('chooses safe inline backtick delimiters for %s', text => {
    const e = editor(text, 0, text.length); e.command(markdownCommand('inlineCode'));
    expect(e.source()).toBe(text === '`tick`' ? '`` `tick` ``' : text === 'a``b' ? '```a``b```' : text === ' value ' ? '`  value  `' : '`🧩 e\u0301`');
    e.command(undo); expect(e.source()).toBe(text);
  });
  it('wraps whole lines with a fence longer than content ticks and selects original content', () => {
    const original = 'before\r\na ``` b  \nend\r\n';
    const e = editor(original, 7, 16); e.command(markdownCommand('fence'));
    expect(e.source()).toBe('before\r\n````\r\na ``` b  \r\n````\nend\r\n');
    expect(e.target.state.sliceDoc(e.target.state.selection.main.from, e.target.state.selection.main.to)).toBe('a ``` b  ');
    e.command(undo); expect(e.source()).toBe(original);
  });
  it('keeps the cursor inside an empty fenced block', () => {
    const e = editor(''); e.command(markdownCommand('fence'));
    expect(e.source()).toBe('```\r\n\r\n```'); expect(e.target.state.selection.main.head).toBe(4);
  });
  it.each(['heading', 'quote', 'bullet', 'ordered', 'task', 'rule', 'fence'] as const)('never inserts %s inside fenced code', id => {
    const original = '```\n# literal\n- [x] code\n```\n'; const e = editor(original, 5, 22);
    expect(e.command(markdownCommand(id))).toBe(false); expect(e.source()).toBe(original);
  });
  it('deduplicates lines shared by multiple ranges and preserves excluded last line', () => {
    const e = editor('a b\nnext\n', 0, 4); e.select([[0, 1], [2, 4]]); e.command(markdownCommand('bullet'));
    expect(e.source()).toBe('- a b\nnext\n'); e.command(undo); expect(e.source()).toBe('a b\nnext\n');
  });
  it.each([['heading', '> # item'], ['quote', 'item'], ['ordered', '> 1. item'], ['bullet', '> - item'], ['task', '> - [ ] item']] as const)('adds or toggles %s in quote context', (id, expected) => {
    const e = editor('> item', 3); e.command(markdownCommand(id)); expect(e.source()).toBe(expected);
  });
  it('provides real commands for all advertised toolbar actions and read-only refuses edits', () => {
    for (const action of formatActions) {
      const e = editor('text', 0, 4); expect(e.command(markdownCommand(action.id))).toBe(true); expect(e.source()).not.toBe('text');
      e.target.dispatch(e.target.state.update({ annotations: isolateHistory.of('full') }));
      e.command(undo); expect(e.source()).toBe('text');
    }
    const state = EditorState.create({ doc: 'read-only', extensions: EditorState.readOnly.of(true) });
    expect(markdownCommand('bold')({ state, dispatch: () => { throw new Error('should not dispatch'); } })).toBe(false);
  });
});
const editorFor = editor;

describe('Markdown Enter, indent and pairing', () => {
  it.each([
    ['- item', '- item\r\n- '], ['1. item', '1. item\r\n2. '], ['- [x] done', '- [x] done\r\n- [ ] '],
    ['- ', ''], ['- [ ] ', ''], ['> - [x] item', '> - [x] item\r\n> - [ ] '],
    ['- outer\n  - inner', '- outer\n  - inner\r\n  - '], ['> quote', '> quote\r\n> '],
    ['```\n- literal', '```\n- literal\r\n'],
  ])('continues or exits %j', (original, expected) => {
    const e = editor(original, original.length); e.command(target => insertNewlineContinueMarkupCommand({ nonTightLists: false })(target) || insertNewlineAndIndent(target));
    expect(e.source()).toBe(expected); e.command(undo); expect(e.source()).toBe(original);
  });
  it('indents and unindents multiline reverse selections, preserving original newlines on undo', () => {
    const original = 'one\r\ntwo\nend\r\n'; const e = editor(original, 7, 0);
    e.command(indentMore); expect(e.source()).toBe('  one\r\n  two\nend\r\n');
    e.command(indentLess); expect(e.source()).toBe(original); e.command(undo); e.command(undo); expect(e.source()).toBe(original);
  });
  it.each(['(', '[', '{', '"', "'"])('pairs %s through the mature bracket extension', bracket => {
    const e = editor(''); const transaction = insertBracket(e.target.state, bracket); expect(transaction).not.toBeNull();
    const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
    e.target.dispatch(transaction!); expect(e.source()).toBe(bracket + (pairs[bracket] ?? bracket));
  });
});
