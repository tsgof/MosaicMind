// @vitest-environment jsdom
import { find,readyResource,show } from './MarkdownInteractions.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,fireEvent,screen,within } from '@testing-library/react';

import { describe,expect,it } from 'vitest';

import { EditorView } from '@codemirror/view';

import { redo,undo,undoDepth } from '@codemirror/commands';

import { literalQuery,matchSummary } from './markdownSearch';

import { setSearchQuery } from '@codemirror/search';

describe('T8 actual CodeMirror resource insertion', () => {

  it('inserts locally at the latest cursor, preserves all source/textFormat, instance and scroll, and undoes/redoes once', async () => {
    const { store, editor, body, content } = await show('中文 🧩 e\u0301  \r\nunchanged\nlast\r\n');
    let reference = ''; act(() => { reference = readyResource(store); editor.dispatch({ selection: { anchor: 1, head: 3 } }); });
    act(() => editor.dispatch({ changes: { from: 0, insert: 'continued ' }, selection: { anchor: 12 } }));
    const before = store.getState().draft!.content; const depth = undoDepth(editor.state); editor.scrollDOM.scrollTop = 40;
    act(() => store.getState().resourceTasks.getState().insert());
    const expected = { ...content, source: 'continued 中文' + reference + ' 🧩 e\u0301  \r\nunchanged\nlast\r\n' };
    // CM offsets count UTF-16; actual insertion uses the newest transaction cursor, not the original range.
    const actual = store.getState().draft!.content;
    expect(actual.format).toBe('markdown');
    if (actual.format === 'markdown' && before.format === 'markdown') expect(actual.source.replace(reference, '')).toBe(before.source);
    expect(actual).toEqual(expected);
    expect(EditorView.findFromDOM(body)).toBe(editor); expect(editor.scrollDOM.scrollTop).toBe(40); expect(undoDepth(editor.state)).toBe(depth + 1);
    act(() => { undo(editor); }); expect(store.getState().draft!.content).toEqual(before);
    act(() => { redo(editor); }); expect(store.getState().draft!.content).toEqual(actual);
    act(() => store.getState().resourceTasks.getState().insert()); expect(store.getState().draft!.content).toEqual(actual);
  });

  it('keeps resource preparation out of pending body retry payloads', async () => {
    const { store, editor, save } = await show('base\r\n'); save.mockRejectedValueOnce(new Error('storage'));
    act(() => editor.dispatch({ changes: { from: 0, insert: 'first ' } })); await act(async () => { await store.getState().save(); });
    const originalCall = save.mock.calls[0]!, originalDraft = originalCall[1];
    act(() => { readyResource(store); store.getState().resourceTasks.getState().insert(); });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => { await store.getState().save(); });
    expect(save.mock.calls[1]![1]).toBe(originalDraft); expect(save.mock.calls[1]![2]).toBe(originalCall[2]);
    expect(save.mock.calls.at(-1)![1].content).toEqual(store.getState().draft!.content);
  });

  it('does not steal file paste from search or composition, and accepts source File drops only after confirmation', async () => {
    const { store, body, content } = await show('safe'); const file = new File(['binary'], 'a.png');
    fireEvent.click(screen.getByRole('button', { name: '查找替换' }));
    fireEvent.paste(screen.getByLabelText('查找文本'), { clipboardData: { files: [file] } }); expect(store.getState().resourceTasks.getState().phase).toBe('idle');
    fireEvent.keyDown(screen.getByLabelText('查找文本'), { key: 'Escape' });
    fireEvent.compositionStart(body); fireEvent.paste(body, { clipboardData: { files: [file] } }); expect(store.getState().resourceTasks.getState().phase).toBe('idle'); fireEvent.compositionEnd(body);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)); });
    fireEvent.drop(body, { dataTransfer: { files: [file], types: ['Files'] } });
    expect(store.getState().resourceTasks.getState()).toMatchObject({ phase: 'ready', items: [{ name: 'a.png', status: '待确认' }] }); expect(store.getState().draft!.content).toEqual(content);
  });

  it('refuses insertion in preview or composition and retains the resource for a later explicit insert', async () => {
    const { store, body, content } = await show('base'); act(() => { readyResource(store); });
    fireEvent.click(screen.getByRole('button', { name: '阅读预览' })); act(() => store.getState().resourceTasks.getState().insert()); expect(store.getState().draft!.content).toEqual(content);
    fireEvent.click(screen.getByRole('button', { name: '源码' })); fireEvent.compositionStart(body); act(() => store.getState().resourceTasks.getState().insert()); expect(store.getState().draft!.content).toEqual(content);
    expect(store.getState().resourceTasks.getState().items[0]!.status).toBe('就绪');
  });
});

describe('current-document search in the real editor', () => {

  it('counts, navigates both directions, replaces current, refreshes after edits and closes with focus restored', async () => {
    const { body, editor, store } = await show('one ONE 中文 🧩 e\u0301 one\r\n');
    find(body, true);
    expect(screen.getByRole('textbox', { name: '替换为' })).toHaveFocus();
    fireEvent.change(screen.getByRole('textbox', { name: '查找文本' }), { target: { value: 'one' } });
    fireEvent.input(screen.getByRole('textbox', { name: '查找文本' }));
    const panel = screen.getByRole('search');
    expect(within(panel).getByRole('status')).toHaveTextContent('0 / 3');
    fireEvent.click(screen.getByRole('button', { name: '下一个' })); expect(editor.state.selection.main.from).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: '下一个' })); expect(editor.state.selection.main.from).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: '上一个' })); expect(editor.state.selection.main.from).toBe(0);
    fireEvent.click(screen.getByLabelText('区分大小写')); expect(within(panel).getByRole('status')).toHaveTextContent('1 / 2');
    fireEvent.input(screen.getByRole('textbox', { name: '替换为' }), { target: { value: '替换' } });
    fireEvent.click(screen.getByRole('button', { name: '替换当前' }));
    expect(store.getState().draft?.content).toMatchObject({ source: '替换 ONE 中文 🧩 e\u0301 one\r\n' });
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: 'one' } }));
    expect(within(panel).getByRole('status')).toHaveTextContent('/ 2');
    fireEvent.keyDown(screen.getByRole('textbox', { name: '查找文本' }), { key: 'Escape' }); expect(screen.queryByRole('search')).not.toBeInTheDocument(); expect(body).toHaveFocus();
  });

  it('replaces all current matches in one undo, preserving mixed EOLs and exact source on undo/redo', async () => {
    const original = '中文 🧩 e\u0301  \r\n中文\n中文\r\n'; const { body, editor, store, content } = await show(original);
    find(body, true);
    fireEvent.input(screen.getByLabelText('查找文本'), { target: { value: '中文' } });
    fireEvent.input(screen.getByLabelText('替换为'), { target: { value: '新 🧩 e\u0301\n行' } });
    const depth = undoDepth(editor.state);
    fireEvent.click(screen.getByRole('button', { name: '全部替换（3 项）' }));
    const expected = original.replaceAll('中文', '新 🧩 e\u0301\r\n行');
    expect(store.getState().draft?.content).toEqual({ ...content, source: expected });
    expect(undoDepth(editor.state)).toBe(depth + 1);
    act(() => { undo(editor); }); expect(store.getState().draft?.content).toEqual(content);
    act(() => { redo(editor); }); expect(store.getState().draft?.content).toEqual({ ...content, source: expected });
  });

  it('uses fresh offsets after editing, supports literal multiline queries and never normalizes characters', async () => {
    const original = 'e\u0301 🧩\r\n中文\nﬃ e\u0301 🧩\n中文\r\n'; const { editor, store, body } = await show(original);
    find(body);
    act(() => editor.dispatch({ effects: setSearchQuery.of(literalQuery('e\u0301 🧩\n中文', '$&\\n')) }));
    expect(matchSummary(editor.state).matches).toHaveLength(2);
    act(() => editor.dispatch({ changes: { from: 0, insert: 'prefix ' } }));
    fireEvent.click(screen.getByRole('button', { name: '全部替换（2 项）' }));
    expect(store.getState().draft?.content).toMatchObject({ source: 'prefix $&\\n\nﬃ $&\\n\r\n' });
    act(() => editor.dispatch({ effects: setSearchQuery.of(literalQuery('f', 'X')) }));
    expect(matchSummary(editor.state).matches).toHaveLength(1); // Only f in prefix; not part of the ligature.
    act(() => editor.dispatch({ effects: setSearchQuery.of(literalQuery('')) }));
    expect(matchSummary(editor.state).matches).toHaveLength(0);
    expect(screen.getByRole('button', { name: '全部替换（0 项）' })).toBeDisabled();
  });

  it('keeps search-only state out of the draft, history, and save payload', async () => {
    const { body, editor, store, content, save } = await show('source 中文\r\n');
    const before = undoDepth(editor.state); find(body); fireEvent.input(screen.getByLabelText('查找文本'), { target: { value: '中文' } });
    fireEvent.click(screen.getByRole('button', { name: '下一个' }));
    expect(undoDepth(editor.state)).toBe(before); expect(store.getState().draft?.content).toEqual(content);
    await act(async () => { await store.getState().save(); }); expect(save).not.toHaveBeenCalled();
  });
});
