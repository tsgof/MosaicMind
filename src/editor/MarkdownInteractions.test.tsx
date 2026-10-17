// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { createWorkspaceStore } from '../state/workspace';
import { RepositoryError, type Note, type NoteDraft } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { markdownContent } from '../domain/noteContent';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { MarkdownSourceEditor } from './MarkdownSourceEditor';
import { createMarkdownSettings } from './markdownSettings';
import { matchSummary, literalQuery } from './markdownSearch';
import { setSearchQuery } from '@codemirror/search';
import { EditorSelection } from '@codemirror/state';
import { resourceReference } from '../domain/resourceReferences';
import type { ResourceReceipt } from '../domain/documentResources';
import { nativeExportFiles } from '../services/documentExport';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { noteId: string; localVersion: number; source: string }) => ({ ...request, analysis: analyzeMarkdown(request.source) }), dispose: () => undefined,
}) }));
beforeAll(() => {
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: () => rect }) });
});
const disposals: (() => void)[] = [];
afterEach(() => { cleanup(); disposals.splice(0).forEach(dispose => dispose()); });
async function show(source: string) {
  const content = { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
  const note: Note = { id: 'one', title: 'metadata', content, plainText: source, excerpt: '', revision: 1, createdAt: '', updatedAt: '', deletedAt: null };
  const save = vi.fn(async (_id: string, draft: NoteDraft, revision: number) => ({ ...note, ...draft, revision: revision + 1 }));
  const store = createWorkspaceStore({ get: async () => note, listPage: async () => ({ items: [], nextCursor: null }), getOrganization: async () => ({ folderId: null, favorite: false }), save } as unknown as NoteRepository, 60000);
  await store.getState().openNote('one'); disposals.push(() => store.getState().dispose());
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined }));
  const ui = render(<MarkdownSourceEditor store={store} settings={settings} disabled={false} />);
  const body = screen.getByRole('textbox', { name: '笔记正文' }), editor = EditorView.findFromDOM(body)!;
  return { store, settings, body, editor, save, content, ...ui };
}
function find(body: HTMLElement, replace = false) { fireEvent.keyDown(body, { key: replace ? 'h' : 'f', code: replace ? 'KeyH' : 'KeyF', ctrlKey: true }); }

function readyResource(store: ReturnType<typeof createWorkspaceStore>) {
  const id = crypto.randomUUID();
  const receipt: ResourceReceipt = { id, noteId: 'one', assetId: crypto.randomUUID(), name: '中文 🧩 [a] &.png', image: true };
  store.getState().resourceTasks.setState({ phase: 'results', target: { noteId: 'one', projectId: null, title: 'metadata' }, items: [{ id, token: id, name: receipt.name, size: 12, bytes: 12, status: '就绪', receipt }] });
  return resourceReference(receipt);
}
describe('T9 real editor export snapshots', () => {
  it.each(['dirty', 'saving', 'error', 'conflict'])('preserves draft, instance, selection, scroll, history and pending save in %s', async status => {
    const { store, editor, body, save } = await show('\ufeff中文 🧩  \r\nlast\r\n');
    act(() => editor.dispatch({ changes: { from: 0, insert: 'visible ' }, selection: { anchor: 2, head: 5 } }));
    let finishSaving: (() => void) | undefined, saving: Promise<boolean> | undefined;
    if (status === 'error' || status === 'conflict') { save.mockRejectedValueOnce(new RepositoryError(status === 'conflict' ? 'conflict' : 'storage', status)); await act(async () => { await store.getState().save(); }); }
    if (status === 'saving') {
      save.mockImplementationOnce(async (_id, draft, revision) => {
        await new Promise<void>(resolve => { finishSaving = resolve; });
        return { ...store.getState().active!, ...draft, revision: revision + 1 };
      });
      act(() => { saving = store.getState().save(); });
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      expect(store.getState().saveStatus).toBe('saving');
    }
    const current = store.getState().draft, version = store.getState().session!.localVersion, selection = editor.state.selection.toJSON(), depth = undoDepth(editor.state), calls = save.mock.calls.length;
    editor.scrollDOM.scrollTop = 30;
    const select = vi.spyOn(nativeExportFiles, 'select').mockResolvedValueOnce(null);
    try {
      await act(async () => { await store.getState().documentExport.getState().start('markdown'); });
      expect(store.getState().documentExport.getState().snapshot).toMatchObject({ source: current!.content.format === 'markdown' ? current!.content.source : '', version, bom: true, eol: 'crlf' });
      expect(store.getState().draft).toBe(current); expect(save).toHaveBeenCalledTimes(calls); expect(editor.state.selection.toJSON()).toEqual(selection); expect(undoDepth(editor.state)).toBe(depth); expect(editor.scrollDOM.scrollTop).toBe(30); expect(EditorView.findFromDOM(body)).toBe(editor);
      if (saving) {
        await act(async () => { finishSaving!(); await saving; });
        expect(save.mock.calls[0]![1].content).toEqual(current!.content);
      } else if (calls) {
        const first = save.mock.calls[0]![1]; await act(async () => { await store.getState().save(); });
        if (status === 'conflict') expect(save).toHaveBeenCalledTimes(calls);
        else expect(save.mock.calls[1]![1]).toBe(first);
      }
      act(() => { undo(editor); }); expect(store.getState().draft!.content).toMatchObject({ source: '\ufeff中文 🧩  \r\nlast\r\n' }); act(() => { redo(editor); }); expect(store.getState().draft!.content).toEqual(current!.content);
    } finally { select.mockRestore(); }
  });
  it('refuses export during simulated composition without capturing or changing source', async () => {
    const { store, body, content } = await show('base'); fireEvent.compositionStart(body);
    await act(async () => { await store.getState().documentExport.getState().start('markdown'); });
    expect(store.getState().documentExport.getState().snapshot).toBeNull(); expect(store.getState().draft!.content).toEqual(content); expect(store.getState().documentExport.getState().error).toContain('组合输入'); fireEvent.compositionEnd(body);
  });
});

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
  it('does not steal file paste from title/search or composition, and accepts source File drops only after confirmation', async () => {
    const { store, body, content } = await show('safe'); const file = new File(['binary'], 'a.png');
    fireEvent.paste(screen.getByLabelText('笔记标题'), { clipboardData: { files: [file] } }); expect(store.getState().resourceTasks.getState().phase).toBe('idle');
    fireEvent.compositionStart(body); fireEvent.paste(body, { clipboardData: { files: [file] } }); expect(store.getState().resourceTasks.getState().phase).toBe('idle'); fireEvent.compositionEnd(body);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)); });
    fireEvent.drop(body, { dataTransfer: { files: [file], types: ['Files'] } });
    expect(store.getState().resourceTasks.getState()).toMatchObject({ phase: 'ready', items: [{ name: 'a.png', status: '待确认' }] }); expect(store.getState().draft!.content).toEqual(content);
  });
  it('refuses insertion in preview or composition and retains the resource for a later explicit insert', async () => {
    const { store, body, content } = await show('base'); act(() => { readyResource(store); });
    fireEvent.click(screen.getByRole('button', { name: '预览' })); act(() => store.getState().resourceTasks.getState().insert()); expect(store.getState().draft!.content).toEqual(content);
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

describe('selection, settings, TOC and input boundaries', () => {
  it('shows source-based selection statistics and leaves body untouched when the title changes', async () => {
    const { editor, store, content } = await show('中文 one 🧩 e\u0301\r\n');
    act(() => editor.dispatch({ selection: EditorSelection.create([EditorSelection.range(0, 2), EditorSelection.range(3, 6), EditorSelection.range(7, 9)]) }));
    expect(screen.getByText('选区 6 字符 · 中文 2 · 英文 1 词')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('笔记标题'), { target: { value: '# 只是元数据标题' } });
    expect(store.getState().draft?.content).toEqual(content);
  });
  it('toolbar retains reverse selection, one history step and editor focus', async () => {
    const { body, editor, store } = await show('中文 🧩 e\u0301  \r\n');
    act(() => editor.dispatch({ selection: { anchor: 2, head: 0 } }));
    fireEvent.mouseDown(screen.getByRole('button', { name: '加粗' })); fireEvent.click(screen.getByRole('button', { name: '加粗' }));
    expect(store.getState().draft?.content).toMatchObject({ source: '**中文** 🧩 e\u0301  \r\n' });
    expect(editor.state.selection.main.anchor).toBe(4); expect(editor.state.selection.main.head).toBe(2); expect(body).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '撤销编辑' })); expect(store.getState().draft?.content).toMatchObject({ source: '中文 🧩 e\u0301  \r\n' });
  });
  it('loaded/changed settings and display modes preserve the exact instance, selection and undo history', async () => {
    const { editor, body, settings, store, rerender } = await show('abc\r\n');
    act(() => editor.dispatch({ changes: { from: 0, insert: 'x' }, selection: { anchor: 1, head: 3 } }));
    const selection = editor.state.selection.toJSON(), depth = undoDepth(editor.state), content = store.getState().draft?.content;
    await act(async () => { await settings.getState().load(); await settings.getState().change({ font: 'serif', fontSize: 21, wrap: false, width: 960, split: 61 }); });
    for (const mode of ['预览', '源码', '分栏']) fireEvent.click(screen.getByRole('button', { name: mode }));
    expect(EditorView.findFromDOM(body)).toBe(editor); expect(editor.state.selection.toJSON()).toEqual(selection); expect(undoDepth(editor.state)).toBe(depth); expect(store.getState().draft?.content).toEqual(content);
    rerender(<MarkdownSourceEditor store={store} settings={settings} disabled />);
    expect(screen.getByRole('button', { name: '加粗' })).toBeDisabled(); find(body, true); expect(screen.getByLabelText('替换为')).toBeDisabled();
    fireEvent.keyDown(body, { key: 'z', ctrlKey: true }); expect(store.getState().draft?.content).toEqual(content);
  });
  it('uses AST headings for TOC and refuses a retained stale click before the next parse', async () => {
    const original = '# 同名\r\n\r\n## 同名\n\n```\n# false\n```\n';
    const { editor, store, content } = await show(original); fireEvent.click(screen.getByRole('button', { name: '文档目录' }));
    const nav = screen.getByRole('navigation', { name: '当前文档目录' });
    await waitFor(() => expect(within(nav).getAllByRole('button', { name: '同名' })).toHaveLength(2));
    const second = within(nav).getAllByRole('button')[1]!; const depth = undoDepth(editor.state);
    fireEvent.click(second); expect(editor.state.selection.main.head).toBe(editor.state.doc.line(3).from);
    expect(store.getState().draft?.content).toEqual(content); expect(undoDepth(editor.state)).toBe(depth);
    act(() => { editor.dispatch({ changes: { from: 0, insert: 'prefix ' }, selection: { anchor: 2 } }); second.click(); });
    expect(editor.state.selection.main.head).toBe(2);
    expect(screen.getByText('目录正在更新，请稍后定位。')).toBeInTheDocument();
  });
  it('isolates search shortcuts, preview behavior, and composition from destructive commands', async () => {
    const { body, editor, store, content } = await show('中文\r\n');
    const global = vi.fn(); window.addEventListener('keydown', global);
    try {
      fireEvent.compositionStart(body); find(body); fireEvent.click(screen.getByRole('button', { name: '加粗' }));
      expect(screen.queryByRole('search')).not.toBeInTheDocument(); expect(store.getState().draft?.content).toEqual(content);
      fireEvent.compositionEnd(body); find(body); expect(screen.getByRole('search')).toBeInTheDocument();
      global.mockClear(); fireEvent.keyDown(screen.getByLabelText('查找文本'), { key: 'f', ctrlKey: true }); expect(global).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '关闭查找' })); fireEvent.click(screen.getByRole('button', { name: '预览' }));
      expect(screen.getByRole('button', { name: '加粗' })).toBeDisabled();
      fireEvent.keyDown(screen.getByLabelText('Markdown 预览'), { key: 'b', ctrlKey: true }); expect(store.getState().draft?.content).toEqual(content);
      find(screen.getByLabelText('Markdown 预览')); expect(screen.getByRole('search')).toBeInTheDocument(); expect(editor.state.doc.toString()).toBe('中文\n');
    } finally { window.removeEventListener('keydown', global); }
  });
  it('blocks format and history keymaps from the first composition event, before any composed text', async () => {
    const { editor, body, store } = await show('base');
    act(() => { editor.dispatch({ changes: { from: 4, insert: 'next' }, selection: { anchor: 0, head: 4 } }); editor.focus(); });
    fireEvent.compositionStart(body);
    fireEvent.keyDown(body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    fireEvent.keyDown(body, { key: 'b', code: 'KeyB', ctrlKey: true });
    fireEvent.keyDown(body, { key: 'Enter', keyCode: 229, isComposing: true });
    expect(store.getState().draft?.content).toMatchObject({ source: 'basenext' });
    fireEvent.compositionEnd(body);
    await waitFor(() => expect(editor.compositionStarted).toBe(false));
    // CodeMirror drains the first post-composition key for 100 ms on Safari (jsdom's vendor).
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)); });
    fireEvent.keyDown(body, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(store.getState().draft?.content).toMatchObject({ source: '**base**next' });
  });
  it('isolates resource drop/paste from outer material import and requires confirmation before writing', async () => {
    const { body, store, content, container } = await show('safe'); const imported = vi.fn();
    container.addEventListener('drop', imported);
    const event = new Event('drop', { bubbles: true, cancelable: true }); act(() => { body.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true); expect(imported).not.toHaveBeenCalled();
    fireEvent.paste(body, { clipboardData: { files: [new File(['image'], 'image.png')] } });
    expect(store.getState().draft?.content).toEqual(content);
    expect(store.getState().resourceTasks.getState()).toMatchObject({ phase: 'ready', target: { noteId: 'one' }, items: [{ name: 'image.png', status: '待确认' }] });
  });
});
