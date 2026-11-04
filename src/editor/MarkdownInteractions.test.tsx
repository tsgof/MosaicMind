// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { MemoryDrafts } from '../test/memoryDrafts';
import { needsNativeMarkdownInput } from './nativeMarkdownInput';
import { NoteHistoryControl } from '../NoteHistoryPanel';
import { markdownEditor } from '../application/editorPort';
import type { HistoryBackend, HistoryDetail } from '../domain/noteHistory';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { noteId: string; localVersion: number; source: string }) => ({ ...request, analysis: analyzeMarkdown(request.source) }), dispose: () => undefined,
}) }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function(){this.setAttribute('open','');};
  HTMLDialogElement.prototype.close = function(){this.removeAttribute('open');};
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: () => rect }) });
});
const disposals: (() => void)[] = [];
afterEach(() => { cleanup(); disposals.splice(0).forEach(dispose => dispose()); });
async function show(source: string, drafts?: MemoryDrafts) {
  const content = { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
  const note: Note = { id: drafts ? crypto.randomUUID() : 'one', title: 'metadata', content, plainText: source, excerpt: '', revision: 1, createdAt: '', updatedAt: '', deletedAt: null };
  const save = vi.fn(async (_id: string, draft: NoteDraft, revision: number) => ({ ...note, ...draft, revision: revision + 1 }));
  const store = createWorkspaceStore({ get: async () => note, listPage: async () => ({ items: [], nextCursor: null }), getOrganization: async () => ({ folderId: null, favorite: false }), save } as unknown as NoteRepository, 60000, undefined, undefined, undefined, drafts ? { port: drafts } : undefined);
  await store.getState().openNote(note.id); disposals.push(() => store.getState().dispose());
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined }));
  const ui = render(<MarkdownSourceEditor store={store} settings={settings} disabled={false} />);
  const body = screen.getByRole('textbox', { name: '笔记正文' }), editor = EditorView.findFromDOM(body)!;
  return { store, settings, body, editor, save, content, ...ui };
}
function find(body: HTMLElement, replace = false) { fireEvent.keyDown(body, { key: replace ? 'h' : 'f', code: replace ? 'KeyH' : 'KeyF', ctrlKey: true }); }

it('routes Tab through the selected editor mode and leaves IME composition untouched', async () => {
  const { editor, body, settings, store } = await show('段落');
  act(() => editor.dispatch({ selection: { anchor: 2 } }));
  fireEvent.keyDown(body, { key: 'Tab' });
  expect(store.getState().draft!.content).toMatchObject({ source: '  段落' });

  await act(async () => { await settings.getState().change({ tabMovesFocus: true }); });
  const focusTab = createEvent.keyDown(body, { key: 'Tab' });
  fireEvent(body, focusTab);
  expect(focusTab.defaultPrevented).toBe(false);
  const focusShiftTab = createEvent.keyDown(body, { key: 'Tab', shiftKey: true });
  fireEvent(body, focusShiftTab);
  expect(focusShiftTab.defaultPrevented).toBe(false);
  expect(store.getState().draft!.content).toMatchObject({ source: '  段落' });

  await act(async () => { await settings.getState().change({ tabMovesFocus: false }); });
  act(() => { fireEvent.compositionStart(body); });
  const composingTab = createEvent.keyDown(body, { key: 'Tab', isComposing: true, keyCode: 229 });
  fireEvent(body, composingTab);
  expect(composingTab.defaultPrevented).toBe(false);
  expect(store.getState().draft!.content).toMatchObject({ source: '  段落' });
  act(() => { fireEvent.compositionEnd(body); });
});

it('external patches preserve the mounted editor, CRLF source, mapped selection and one isolated undo unit', async () => {
  const { store, editor, body } = await show('A🧩\r\né  \r\n```unknown\r\nraw\r\n```\r\n');
  const original = store.getState().draft!.content;
  act(() => editor.dispatch({ selection: { anchor: 4 } }));
  const before = undoDepth(editor.state), scroll = editor.scrollDOM.scrollTop;
  let applied = false;
  act(() => { applied = markdownEditor(store)!.patch([{ from: 0, to: 1, expected: 'A', insert: '新行\r\n' }]); });
  expect(applied).toBe(true); expect(EditorView.findFromDOM(body)).toBe(editor);
  expect(undoDepth(editor.state)).toBe(before + 1); expect(editor.scrollDOM.scrollTop).toBe(scroll);
  expect(store.getState().draft!.content).toMatchObject({ source: '新行\r\n🧩\r\né  \r\n```unknown\r\nraw\r\n```\r\n' });
  act(() => { undo(editor); }); expect(store.getState().draft!.content).toEqual(original);
  act(() => { redo(editor); }); expect(store.getState().draft!.content).not.toEqual(original);
  act(() => store.getState().setComposition(true));
  expect(markdownEditor(store)!.patch([{ from: 0, to: 1, expected: '新', insert: 'X' }])).toBe(false);
  act(() => store.getState().setComposition(false));
});

it('T11 opens metadata/details/diff/safe preview without changing editor instance, exact draft, undo stack, selection or composition', async()=>{
  const port=new MemoryDrafts(),ctx=await show('\ufeff# 当前 🧩  \r\n末尾\r\n',port),{editor,store,body,save}=ctx;
  act(()=>editor.dispatch({selection:{anchor:3,head:5}}));
  const raw=JSON.stringify(markdownContent('<script>alert(1)</script>\n![remote](https://history.invalid/a.png)'));
  const detail:HistoryDetail={id:'history-one',noteId:store.getState().active!.id,revision:1,title:'old',createdAt:'2026-01-01T00:00:00Z',reason:'save',format:'markdown',bytes:raw.length,contentHash:null,snapshotHash:null,hashState:'verified-v1',protectedUntil:null,restoredFrom:null,group:'2026-01-01T00',raw,content:JSON.parse(raw) as HistoryDetail['content'],issue:null};
  const backend:HistoryBackend={historyPage:vi.fn(async()=>({items:[detail],next:null,range:{epoch:1,count:1,bytes:raw.length,oldest:1,newest:1,removed:0}})),historyDetail:vi.fn(async()=>detail)};
  const draft=structuredClone(store.getState().draft),selection=editor.state.selection.toJSON(),depth=undoDepth(editor.state);
  render(<NoteHistoryControl store={store} backend={backend}/>);
  fireEvent.click(screen.getByRole('button',{name:'历史版本'}));await screen.findByRole('dialog',{name:'文档历史版本'});expect(backend.historyDetail).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button',{name:/r1 · old/}));await screen.findByRole('button',{name:'与可见草稿比较'});
  fireEvent.click(screen.getByRole('button',{name:'与可见草稿比较'}));expect(screen.getByText(/比较对象：可见草稿/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'安全预览'}));await waitFor(()=>expect(document.querySelector('.history-preview .markdown-preview-body')).not.toBeNull());
  expect(document.querySelector('.history-preview script,.history-preview img[src],.history-preview iframe')).toBeNull();
  act(()=>store.getState().setComposition(true));expect(screen.getByRole('button',{name:'与可见草稿比较'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'返回编辑'}));expect(EditorView.findFromDOM(body)).toBe(editor);expect(editor.state.selection.toJSON()).toEqual(selection);expect(undoDepth(editor.state)).toBe(depth);expect(store.getState().draft).toEqual(draft);expect(save).not.toHaveBeenCalled();
  act(()=>store.getState().setComposition(false));
});

it('T11 scheduled maintenance runs with history closed and leaves a held visible draft untouched',async()=>{
  const {store,editor,body,save}=await show('held\r\n',new MemoryDrafts());
  act(()=>{store.getState().session!.recoveryHold=true;store.setState({recoveryHold:true});editor.dispatch({changes:{from:4,insert:' newer'},selection:{anchor:2,head:4}});});
  const draft=structuredClone(store.getState().draft),selection=editor.state.selection.toJSON(),depth=undoDepth(editor.state);
  const backend:HistoryBackend={historyPage:vi.fn(),historyDetail:vi.fn()};
  let reject!:(reason:Error)=>void;
  const maintain=vi.fn(()=>new Promise<never>((_resolve,no)=>{reject=no;})),interval=vi.spyOn(globalThis,'setInterval');
  render(<NoteHistoryControl store={store} backend={backend} maintain={maintain}/>);
  const tick=interval.mock.calls.find(call=>call[1]===60_000)?.[0] as (()=>void)|undefined;interval.mockRestore();expect(tick).toBeTypeOf('function');
  await act(async()=>{tick!();tick!();});expect(maintain).toHaveBeenCalledExactlyOnceWith(store.getState().active!.id);expect(backend.historyPage).not.toHaveBeenCalled();
  await act(async()=>{reject(new Error('native busy'));});
  expect(store.getState().recoveryHold).toBe(true);expect(store.getState().draft).toEqual(draft);expect(save).not.toHaveBeenCalled();expect(EditorView.findFromDOM(body)).toBe(editor);expect(editor.state.selection.toJSON()).toEqual(selection);expect(undoDepth(editor.state)).toBe(depth);
});

function readyResource(store: ReturnType<typeof createWorkspaceStore>) {
  const id = crypto.randomUUID();
  const receipt: ResourceReceipt = { id, noteId: 'one', assetId: crypto.randomUUID(), name: '中文 🧩 [a] &.png', image: true };
  store.getState().resourceTasks.setState({ phase: 'results', target: { noteId: 'one', projectId: null, title: 'metadata' }, items: [{ id, token: id, name: receipt.name, size: 12, bytes: 12, status: '就绪', receipt }] });
  return resourceReference(receipt);
}

async function compatible(source: string, drafts?: MemoryDrafts) {
  const context = await show(source, drafts);
  await act(async () => { await context.settings.getState().load(); await context.settings.getState().change({ inputMode: 'compatible' }); });
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '笔记正文' });
  expect(input.tagName).toBe('TEXTAREA');
  return { ...context, input };
}

describe('native Markdown input compatibility', () => {
  it('automatically scopes the workaround to Windows desktop WebView2 149, with explicit overrides', () => {
    const affected = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/149.0.0.0 Edg/149.0.0.0';
    expect(needsNativeMarkdownInput('auto', true, affected)).toBe(true);
    expect(needsNativeMarkdownInput('auto', false, affected)).toBe(false);
    expect(needsNativeMarkdownInput('auto', true, affected.replaceAll('149.', '150.'))).toBe(false);
    expect(needsNativeMarkdownInput('auto', true, affected.replace('Windows', 'Macintosh'))).toBe(false);
    expect(needsNativeMarkdownInput('standard', true, affected)).toBe(false);
    expect(needsNativeMarkdownInput('compatible', false, 'Firefox')).toBe(true);
  });

  it('keeps every direct IME insertText commit without composition events, saves exact source and retains history', async () => {
    const original = '前文 🧩\r\n不变\n';
    const port = new MemoryDrafts(), { input, editor, store, body, save } = await compatible(original, port);
    let expected = editor.state.doc.toString();
    for (const text of ['你好', '你好', '你好', '你好', '你好', '你好', '，。？！']) {
      expected += text;
      act(() => { input.value = expected; input.setSelectionRange(expected.length, expected.length); fireEvent.input(input, { inputType: 'insertText', data: text }); });
      expect(editor.state.doc.toString()).toBe(expected);
      expect(input.value).toBe(expected);
      expect(editor.state.selection.main.head).toBe(expected.length);
      fireEvent.input(input, { inputType: 'insertText', data: text });
      expect(editor.state.doc.toString()).toBe(expected);
    }
    const confirmed = original + '你好'.repeat(6) + '，。？！';
    expect(store.getState().draft!.content).toMatchObject({ source: confirmed });
    await act(async () => { expect(await store.getState().save()).toBe(true); });
    expect(save.mock.calls.at(-1)![1].content).toMatchObject({ source: confirmed });
    expect(port.writes.at(-1)!.draft.content).toMatchObject({ source: confirmed });
    expect(EditorView.findFromDOM(body)).toBe(editor);
    act(() => { undo(editor); }); expect(input.value).toBe('前文 🧩\n不变\n');
    act(() => { redo(editor); }); expect(input.value).toBe(expected);
  });

  it.each([true, false])('waits for the native composition final input (end first: %s), without rewriting preedit or saving it', async endFirst => {
    const port = new MemoryDrafts(), { input, editor, settings, store, save } = await compatible('前文\r\n', port);
    act(() => { editor.dispatch({ selection: { anchor: editor.state.doc.length } }); input.focus(); });
    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: '前文\nnihao' }, inputType: 'insertCompositionText', isComposing: true });
    await act(async () => { await settings.getState().change({ fontSize: 21, wrap: false }); expect(await store.getState().save()).toBe(false); });
    expect(input.value).toBe('前文\nnihao'); expect(editor.state.doc.toString()).toBe('前文\n'); expect(save).not.toHaveBeenCalled();
    act(() => {
      if (endFirst) fireEvent.compositionEnd(input, { data: '你好' });
      input.value = '前文\n你好'; input.setSelectionRange(input.value.length, input.value.length);
      fireEvent.input(input, { inputType: 'insertText', data: '你好' });
      if (!endFirst) fireEvent.compositionEnd(input, { data: '你好' });
    });
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    expect(input.value).toBe('前文\n你好'); expect(store.getState().draft!.content).toMatchObject({ source: '前文\r\n你好' });
    await act(async () => { expect(await store.getState().save()).toBe(true); });
    expect(save.mock.calls[0]![1].content).toMatchObject({ source: '前文\r\n你好' });
  });

  it('preserves native reverse selections, format commands, unified keyboard/context history and emoji replacement', async () => {
    const { input, editor, store } = await compatible('中文 🧩\r\n');
    act(() => { input.focus(); input.setSelectionRange(0, 2, 'backward'); fireEvent.select(input); });
    fireEvent.click(screen.getByRole('button', { name: '加粗' }));
    expect(input.value).toBe('**中文** 🧩\n'); expect(input.selectionDirection).toBe('backward');
    expect(input.selectionStart).toBe(2); expect(input.selectionEnd).toBe(4); expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: 'z', code: 'KeyZ', ctrlKey: true }); expect(input.value).toBe('中文 🧩\n');
    fireEvent(input, new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyRedo' })); expect(input.value).toBe('**中文** 🧩\n');
    act(() => { input.value = '**中文** 🧠\n'; input.setSelectionRange(9, 9); fireEvent.input(input, { inputType: 'insertText', data: '🧠' }); });
    expect(store.getState().draft!.content).toMatchObject({ source: '**中文** 🧠\r\n' });
    act(() => { undo(editor); }); expect(input.value).toBe('**中文** 🧩\n');
  });

  it('defers input-mode changes until native composition commits, and ignores canceled compositions', async () => {
    const { input, editor, settings, store, content } = await compatible('原文\r\n');
    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: '原文\nnihao' }, isComposing: true });
    fireEvent.input(input, { target: { value: '原文\n' }, isComposing: true });
    fireEvent.compositionEnd(input, { data: '' });
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    expect(store.getState().draft!.content).toEqual(content); expect(undoDepth(editor.state)).toBe(0);
    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: '原文\nnihao' }, isComposing: true });
    await act(async () => { await settings.getState().change({ inputMode: 'standard' }); });
    expect(input).toBeInTheDocument(); expect(input.value).toBe('原文\nnihao');
    act(() => { input.value = '原文\n你好'; input.setSelectionRange(input.value.length, input.value.length); fireEvent.compositionEnd(input, { data: '你好' }); });
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(editor.state.doc.toString()).toBe('原文\n你好');
    expect(store.getState().draft!.content).toMatchObject({ source: '原文\r\n你好' });
  });

  it('uses the native edit position among identical line breaks, preserving untouched mixed EOLs', async () => {
    const { input, editor, store } = await compatible('A\r\n\nB');
    act(() => {
      input.setSelectionRange(2, 2);
      fireEvent(input, new InputEvent('beforeinput', { bubbles: true, inputType: 'insertLineBreak' }));
      input.value = 'A\n\n\nB'; input.setSelectionRange(3, 3);
      fireEvent.input(input, { inputType: 'insertLineBreak' });
    });
    expect(store.getState().draft!.content).toMatchObject({ source: 'A\r\n\r\n\nB' });
    act(() => { undo(editor); }); expect(store.getState().draft!.content).toMatchObject({ source: 'A\r\n\nB' });
  });

  it('flushes an ended native commit before the next composition starts in the same event loop', async () => {
    const { input, editor, store } = await compatible('原文\r\n\n');
    act(() => {
      input.setSelectionRange(3, 3);
      fireEvent.compositionStart(input);
      input.value = '原文\n你好\n'; input.setSelectionRange(5, 5);
      fireEvent.compositionEnd(input, { data: '你好' });
      fireEvent.compositionStart(input);
      input.value = '原文\n你好世界\n'; input.setSelectionRange(7, 7);
      fireEvent.compositionEnd(input, { data: '世界' });
    });
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    expect(editor.state.doc.toString()).toBe(input.value);
    expect(store.getState().draft!.content).toMatchObject({ source: '原文\r\n你好世界\n' });
  });

  it('keeps search/replace, readonly, input-mode changes and resource insertion on the same editor state', async () => {
    const { input, body, editor, store, settings, rerender } = await compatible('中文\r\n中文\n');
    find(input, true);
    fireEvent.input(screen.getByLabelText('查找文本'), { target: { value: '中文' } });
    fireEvent.input(screen.getByLabelText('替换为'), { target: { value: '你好' } });
    fireEvent.click(screen.getByRole('button', { name: '全部替换（2 项）' })); expect(input.value).toBe('你好\n你好\n');
    fireEvent.keyDown(screen.getByLabelText('查找文本'), { key: 'Escape' }); expect(input).toHaveFocus();
    const content = store.getState().draft!.content, depth = undoDepth(editor.state);
    await act(async () => { await settings.getState().change({ inputMode: 'standard' }); await settings.getState().change({ inputMode: 'compatible' }); });
    expect(EditorView.findFromDOM(body)).toBe(editor); expect(undoDepth(editor.state)).toBe(depth); expect(store.getState().draft!.content).toEqual(content);
    const current = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '笔记正文' });
    let reference = ''; act(() => { reference = readyResource(store); editor.dispatch({ selection: { anchor: 0 } }); store.getState().resourceTasks.getState().insert(); });
    expect(current.value.startsWith(reference)).toBe(true);
    rerender(<MarkdownSourceEditor store={store} settings={settings} disabled />);
    expect(current).toHaveProperty('readOnly', true);
    expect(editor.state.readOnly).toBe(true);
  });
});
describe('T10 real CodeMirror checkpoints', () => {
  it('retains every native DOM commit across repeated composition, both final-event orders, and undo/redo', async () => {
    const port = new MemoryDrafts(), { store, editor, body, save } = await show('前文 🧩 ', port);
    act(() => { editor.dispatch({ selection: { anchor: editor.state.doc.length } }); editor.focus(); });
    const nativeText = (text: string) => {
      const line = body.querySelector('.cm-line')!;
      const node = line.firstChild as Text;
      node.data = text;
      document.getSelection()!.collapse(node, text.length);
      fireEvent.input(body, { inputType: 'insertCompositionText', isComposing: true, data: text });
    };
    let expected = '前文 🧩 ';
    for (const [index, text] of ['你好', '你好', '连续', '上屏', '第三次', '结束'].entries()) {
      fireEvent.compositionStart(body);
      await act(async () => { nativeText(expected + 'nihao'); });
      expect(editor.state.doc.toString()).toBe(expected + 'nihao');
      act(() => {
        if (index % 2 === 0) fireEvent.compositionEnd(body, { data: text });
        nativeText(expected + text);
        if (index % 2 !== 0) fireEvent.compositionEnd(body, { data: text });
      });
      expected += text;
      await waitFor(() => expect(store.getState().session!.composing).toBe(false));
      expect(editor.state.doc.toString()).toBe(expected);
      expect(store.getState().draft!.content).toMatchObject({ source: expected });
      await act(async () => { expect(await store.getState().save()).toBe(true); });
      expect(save.mock.calls.at(-1)![1].content).toMatchObject({ source: expected });
      expect(port.writes.at(-1)!.draft.content).toMatchObject({ source: expected });
      expect(EditorView.findFromDOM(body)).toBe(editor);
      expect(editor.state.selection.main.head).toBe(expected.length);
    }
    act(() => { undo(editor); });
    // Rapid adjacent compositions share the normal CodeMirror history group.
    expect(store.getState().draft!.content).toMatchObject({ source: '前文 🧩 ' });
    act(() => { redo(editor); });
    expect(store.getState().draft!.content).toMatchObject({ source: expected });
  });
  it('does not let an earlier composition end unlock the next composition', async () => {
    const { store, body, save } = await show('base');
    fireEvent.compositionStart(body);
    fireEvent.compositionEnd(body);
    fireEvent.compositionStart(body);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(store.getState().session!.composing).toBe(true);
    await act(async () => { expect(await store.getState().save()).toBe(false); });
    expect(save).not.toHaveBeenCalled();
    fireEvent.compositionEnd(body);
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    expect(store.getState().draft!.content).toMatchObject({ source: 'base' });
  });
  it('keeps saving blocked until the final native composition mutation has reached CodeMirror', async () => {
    const port = new MemoryDrafts(), { store, body, editor, save } = await show('base', port);
    act(() => { editor.dispatch({ selection: { anchor: 4 } }); editor.focus(); });
    fireEvent.compositionStart(body);
    act(() => editor.dispatch({ changes: { from: 4, insert: 'nihao' }, selection: { anchor: 9 } }));
    fireEvent.compositionEnd(body, { data: '你好' });
    // WebView IMEs can deliver their final DOM mutation after compositionend.
    expect(store.getState().session!.composing).toBe(true);
    await act(async () => {
      expect(await store.getState().save()).toBe(false);
      expect(await store.getState().checkpointDraft()).toBe(false);
      editor.dispatch({ changes: { from: 4, to: 9, insert: '你好' }, selection: { anchor: 6 } });
    });
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    await act(async () => { expect(await store.getState().save()).toBe(true); });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![1].content).toMatchObject({ source: 'base你好' });
    expect(port.writes.at(-1)!.draft.content).toMatchObject({ source: 'base你好' });
  });
  it('preserves exact content/textFormat, instance, selection, scroll and undo history through native-port publication', async () => {
    const port = new MemoryDrafts(), { store, editor, body, content, save } = await show('\ufeff# 中文 🧩 e\u0301  \r\nlast\r\n', port);
    act(() => editor.dispatch({ changes: { from: 2, insert: '检查点 ' }, selection: { anchor: 3, head: 6 } }));
    const draft = structuredClone(store.getState().draft), selection = editor.state.selection.toJSON(), depth = undoDepth(editor.state); editor.scrollDOM.scrollTop = 30;
    await act(async () => { expect(await store.getState().checkpointDraft()).toBe(true); });
    expect([...port.records.values()][0]!.draft).toEqual(draft); expect(save).not.toHaveBeenCalled();
    expect(EditorView.findFromDOM(body)).toBe(editor); expect(editor.state.selection.toJSON()).toEqual(selection); expect(editor.scrollDOM.scrollTop).toBe(30); expect(undoDepth(editor.state)).toBe(depth);
    act(() => { undo(editor); }); expect(store.getState().draft!.content).toEqual(content); act(() => { redo(editor); }); expect(store.getState().draft).toEqual(draft);
  });
  it('defers checkpoints and body saves during simulated composition, then checkpoints confirmed source without rebuilding', async () => {
    const port = new MemoryDrafts(), { store, editor, body, save } = await show('base\r\n', port);
    fireEvent.compositionStart(body); act(() => editor.dispatch({ changes: { from: 0, insert: '候选' } }));
    await act(async () => { expect(await store.getState().checkpointDraft()).toBe(false); expect(await store.getState().save()).toBe(false); });
    expect(port.writes).toHaveLength(0); expect(save).not.toHaveBeenCalled(); fireEvent.compositionEnd(body);
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    await act(async () => { expect(await store.getState().checkpointDraft()).toBe(true); });
    expect([...port.records.values()][0]!.draft).toEqual(store.getState().draft); expect(EditorView.findFromDOM(body)).toBe(editor);
  });
  it('separates checkpoint failure from body status and retries without touching the editor', async () => {
    const port = new MemoryDrafts(), { store, editor, body, save } = await show('base', port);
    act(() => editor.dispatch({ changes: { from: 4, insert: ' 新输入' } })); const draft = store.getState().draft;
    port.failWrite = true; await act(async () => { expect(await store.getState().checkpointDraft()).toBe(false); });
    expect(store.getState().saveStatus).toBe('dirty'); expect(store.getState().draftRecovery!.store.getState().checkpoint).toBe('error'); expect(save).not.toHaveBeenCalled();
    port.failWrite = false; await act(async () => { expect(await store.getState().checkpointDraft()).toBe(true); });
    expect(store.getState().draft).toBe(draft); expect(EditorView.findFromDOM(body)).toBe(editor);
  });
});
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

describe('selection, settings, TOC and input boundaries', () => {
  it('edits, searches, locates and saves in live mode with shared source, history and readonly guards', async () => {
    const original = '# 标题 🧩\r\n\r\n正文 **保留**\r\n\r\n- [ ] 检查\r\n\r\n';
    const { editor, store, body, save, settings, rerender } = await show(original);
    act(() => editor.dispatch({ selection: { anchor: editor.state.doc.length } }));
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    expect(editor.dom).toHaveClass('cm-live-markdown');
    const task = screen.getByRole('checkbox', { name: '切换任务状态' }); fireEvent.click(task);
    expect(store.getState().draft?.content).toMatchObject({ source: original.replace('[ ]', '[x]') });
    expect(undoDepth(editor.state)).toBe(1);
    find(body, true); fireEvent.input(screen.getByLabelText('查找文本'), { target: { value: '正文' } });
    fireEvent.input(screen.getByLabelText('替换为'), { target: { value: '中文 e\u0301' } });
    fireEvent.click(screen.getByRole('button', { name: '全部替换（1 项）' }));
    expect(screen.getByRole('button', { name: '即时编辑' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '关闭查找' }));
    fireEvent.click(screen.getByRole('button', { name: '文档目录' }));
    fireEvent.click(await screen.findByRole('button', { name: '标题 🧩' })); expect(editor.state.selection.main.head).toBe(0);
    expect(document.querySelector('.markdown-preview-body')).toBeNull();
    for (const mode of ['源码', '分栏', '即时编辑']) fireEvent.click(screen.getByRole('button', { name: mode }));
    expect(EditorView.findFromDOM(body)).toBe(editor); expect(undoDepth(editor.state)).toBe(2);
    act(() => { undo(editor); undo(editor); }); expect(store.getState().draft?.content).toMatchObject({ source: original });
    act(() => { redo(editor); redo(editor); });
    await act(async () => { expect(await store.getState().save()).toBe(true); });
    expect(save.mock.calls.at(-1)![1].content).toMatchObject({ source: original.replace('[ ]', '[x]').replace('正文', '中文 e\u0301') });
    rerender(<MarkdownSourceEditor store={store} settings={settings} disabled />);
    expect(screen.getByRole('button', { name: '加粗' })).toBeDisabled();
    expect(editor.state.readOnly).toBe(true);
  });
  it('keeps live composition DOM and settings intact until the final native commit, and preserves recoveryHold', async () => {
    const { editor, body, store, settings, content, save } = await show('**原文**\r\n\r\n', new MemoryDrafts());
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    act(() => { editor.dispatch({ selection: { anchor: 3 } }); store.getState().session!.recoveryHold = true; store.setState({ recoveryHold: true }); });
    const host = editor.contentDOM, size = document.querySelector('.markdown-panel')!.getAttribute('style');
    fireEvent.compositionStart(body);
    const controlMouse = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => screen.getByRole('button', { name: '编辑外观' }).dispatchEvent(controlMouse));
    fireEvent.click(screen.getByRole('button', { name: '编辑外观' }));
    expect(controlMouse.defaultPrevented).toBe(true); expect(screen.queryByRole('group', { name: 'Markdown 外观设置' })).toBeNull();
    fireEvent.mouseDown(screen.getByRole('button', { name: '源码' })); fireEvent.click(screen.getByRole('button', { name: '源码' }));
    await act(async () => { await settings.getState().change({ fontSize: 25, inputMode: 'compatible' }); });
    expect(editor.contentDOM).toBe(host); expect(document.querySelector('.markdown-native-input')).toBeNull();
    expect(document.querySelector('.markdown-panel')!.getAttribute('style')).toBe(size);
    expect(screen.getByRole('button', { name: '即时编辑' })).toHaveAttribute('aria-pressed', 'true');
    await act(async () => { expect(await store.getState().save()).toBe(false); }); expect(save).not.toHaveBeenCalled();
    fireEvent.compositionEnd(body);
    await waitFor(() => expect(document.querySelector('.markdown-native-input')).not.toBeNull());
    expect(store.getState().draft?.content).toEqual(content); expect(store.getState().recoveryHold).toBe(true);
    expect(editor.dom).toHaveClass('cm-live-markdown', 'cm-native-live');
  });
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
    for (const mode of ['阅读预览', '源码', '即时编辑', '分栏']) fireEvent.click(screen.getByRole('button', { name: mode }));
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
      fireEvent.compositionEnd(body);
      await waitFor(() => expect(store.getState().session!.composing).toBe(false));
      find(body); expect(screen.getByRole('search')).toBeInTheDocument();
      global.mockClear(); fireEvent.keyDown(screen.getByLabelText('查找文本'), { key: 'f', ctrlKey: true }); expect(global).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '关闭查找' })); fireEvent.click(screen.getByRole('button', { name: '阅读预览' }));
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

describe('native live Markdown source windows', () => {
  it('restores native focus after document mouseup finishes the projected selection', async () => {
    const { input, editor } = await compatible('# 标题\n\n正文\n');
    act(() => { editor.dispatch({ selection: { anchor: editor.state.doc.length } }); input.focus(); });
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    await waitFor(() => expect(input).toHaveFocus());
    const heading = editor.contentDOM.querySelector('.cm-live-h1')!;
    const finish = () => { editor.dispatch({ selection: { anchor: 2 } }); editor.focus(); };
    document.addEventListener('mouseup', finish, { once: true });
    fireEvent.mouseDown(heading, { button: 0 });
    // The rendered heading can be replaced by the input before mouseup.
    fireEvent.mouseUp(input, { button: 0 });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input.value).toBe('# 标题'); expect(editor.state.selection.main.head).toBe(2);
  });

  it('ignores stale readonly DOM selections while the native widget owns the caret', async () => {
    const { input, editor, store } = await compatible('# 标题\r\n\r\n正文\r\n');
    const head = editor.state.doc.toString().indexOf('正文') + 1;
    act(() => { editor.dispatch({ selection: { anchor: head } }); input.focus(); });
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    await waitFor(() => expect(input).toHaveFocus());
    const heading = editor.contentDOM.querySelector('.cm-live-h1')!;
    act(() => { document.getSelection()!.collapse(heading, 0); document.dispatchEvent(new Event('selectionchange')); });
    expect(editor.state.selection.main.head).toBe(head); expect(input.selectionStart + Number(input.dataset.sourceFrom)).toBe(head);
    expect(undoDepth(editor.state)).toBe(0); expect(store.getState().draft?.content).toMatchObject({ source: '# 标题\r\n\r\n正文\r\n' });
  });

  it('uses native source slots for multiline blocks and keeps content outside the window formatted', async () => {
    const original = '# 标题\r\n\r\n```ts\r\nconst text = "**原样**";\r\n第二行 🧩\r\n```\r\n\r\n**结尾**\r\n';
    const { input, editor, store } = await compatible(original);
    act(() => editor.dispatch({ selection: { anchor: editor.state.doc.toString().indexOf('第二行') } }));
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    expect(editor.contentDOM.querySelector('.cm-native-live-slot')).not.toBeNull();
    expect(input.parentElement).toBe(editor.scrollDOM);
    expect(input.value).toBe('```ts\nconst text = "**原样**";\n第二行 🧩\n```');
    expect(editor.contentDOM.querySelector('.cm-live-h1')?.textContent).toBe('标题');
    expect(editor.contentDOM.querySelector('.cm-live-strong')?.textContent).toBe('结尾');
    act(() => { editor.dispatch({ selection: { anchor: Number(input.dataset.sourceFrom) } }); input.focus(); });
    fireEvent.keyDown(input, { key: 'ArrowLeft', code: 'ArrowLeft' });
    expect(editor.state.selection.main.head).toBe(editor.state.doc.toString().indexOf('```ts') - 1);
    fireEvent.keyDown(input, { key: 'ArrowRight', code: 'ArrowRight' });
    expect(input.value.startsWith('```ts')).toBe(true);
    expect(store.getState().draft?.content).toMatchObject({ source: original }); expect(undoDepth(editor.state)).toBe(0);
  });

  it('joins blocks with Delete/Backspace across a local window and restores mixed line endings on undo', async () => {
    const original = '# 前文\r\n\r\n正文 🧩\n\n尾部\r\n';
    const { input, editor, store } = await compatible(original);
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    const from = editor.state.doc.toString().indexOf('正文');
    act(() => { editor.dispatch({ selection: { anchor: from } }); input.focus(); });
    fireEvent.keyDown(input, { key: 'Backspace', code: 'Backspace' });
    expect(store.getState().draft?.content).toMatchObject({ source: original.replace('\r\n\r\n', '\r\n') });
    act(() => { undo(editor); editor.dispatch({ selection: { anchor: from + '正文 🧩'.length } }); });
    fireEvent.keyDown(input, { key: 'Delete', code: 'Delete' });
    expect(store.getState().draft?.content).toMatchObject({ source: original.replace('🧩\n\n', '🧩\n') });
    act(() => { undo(editor); }); expect(store.getState().draft?.content).toMatchObject({ source: original });
  });

  it('renders a completed heading after Enter while keeping the same native host and exact source/history', async () => {
    const { input, editor, store, save } = await compatible('# nihao');
    act(() => { editor.dispatch({ selection: { anchor: editor.state.doc.length } }); input.focus(); });
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    expect(editor.dom).toHaveClass('cm-native-live', 'cm-live-markdown');
    expect(input.value).toBe('# nihao');
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(editor.state.doc.toString()).toBe('# nihao\n');
    expect(input.value).toBe(''); expect(input.dataset.sourceFrom).toBe('8');
    expect(editor.contentDOM.querySelector('.cm-live-h1')?.textContent).toBe('nihao');
    expect(screen.getByRole('textbox', { name: '笔记正文' })).toBe(input);
    expect(store.getState().draft?.content).toMatchObject({ source: '# nihao\r\n' });
    fireEvent.keyDown(input, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(input.value).toBe('# nihao'); expect(editor.state.doc.toString()).toBe('# nihao');
    fireEvent.keyDown(input, { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(input.value).toBe('');
    await act(async () => { expect(await store.getState().save()).toBe(true); });
    expect(save.mock.calls.at(-1)![1].content).toMatchObject({ source: '# nihao\r\n' });
  });

  it.each([true, false])('keeps local preedit untouched and commits at the original nonzero source offset (end first: %s)', async endFirst => {
    const original = '# 已排版\r\n\r\n正文 🧩\n\n尾部  \r\n';
    const { input, editor, store, save, settings } = await compatible(original, new MemoryDrafts());
    act(() => editor.dispatch({ selection: { anchor: editor.state.doc.toString().indexOf('正文') + 2 } }));
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    const offset = Number(input.dataset.sourceFrom), prefix = input.value;
    expect(offset).toBeGreaterThan(0); expect(prefix).toBe('正文 🧩');
    act(() => { input.focus(); input.setSelectionRange(prefix.length, prefix.length); fireEvent.select(input); });
    for (const text of ['你好', '你好', '世界']) {
      const before = input.value;
      fireEvent.compositionStart(input);
      fireEvent.input(input, { target: { value: before + 'nihao' }, inputType: 'insertCompositionText', isComposing: true });
      await act(async () => { await settings.getState().change({ fontSize: 21 }); expect(await store.getState().save()).toBe(false); });
      expect(input.value).toBe(before + 'nihao'); expect(Number(input.dataset.sourceFrom)).toBe(offset);
      act(() => {
        if (endFirst) fireEvent.compositionEnd(input, { data: text });
        input.value = before + text; input.setSelectionRange(input.value.length, input.value.length);
        fireEvent.input(input, { inputType: 'insertText', data: text });
        if (!endFirst) fireEvent.compositionEnd(input, { data: text });
      });
      await waitFor(() => expect(store.getState().session!.composing).toBe(false));
      expect(input.value).toBe(before + text); expect(input).toHaveFocus();
    }
    expect(store.getState().draft?.content).toMatchObject({ source: original.replace('正文 🧩', '正文 🧩你好你好世界') });
    await act(async () => { expect(await store.getState().save()).toBe(true); });
    expect(save.mock.calls.at(-1)![1].content).toMatchObject({ source: original.replace('正文 🧩', '正文 🧩你好你好世界') });
    act(() => { undo(editor); }); expect(store.getState().draft?.content).toMatchObject({ source: original });
  });

  it('maps reverse cross-block selections, whole-document select/cut/paste and commands to the common history', async () => {
    const original = '# 标题\r\n\r\n中文 🧩\n\n尾部\r\n';
    const { input, editor, store } = await compatible(original);
    fireEvent.click(screen.getByRole('button', { name: '即时编辑' }));
    act(() => { editor.dispatch({ selection: { anchor: editor.state.doc.toString().indexOf('尾部') + 2, head: 8 } }); input.focus(); });
    expect(input.selectionDirection).toBe('backward'); expect(input.value).toBe('中文 🧩\n\n尾部');
    expect(input.selectionStart + Number(input.dataset.sourceFrom)).toBe(8);
    fireEvent.keyDown(input, { key: 'a', code: 'KeyA', ctrlKey: true });
    expect(input.value).toBe(editor.state.doc.toString()); expect(input.selectionStart).toBe(0); expect(input.selectionEnd).toBe(editor.state.doc.length);
    fireEvent(input, new InputEvent('beforeinput', { bubbles: true, inputType: 'insertFromPaste' }));
    act(() => { input.value = '替换 🧠\n\n# 新标题\n'; input.setSelectionRange(input.value.length, input.value.length); fireEvent.input(input, { inputType: 'insertFromPaste' }); });
    expect(store.getState().draft?.content).toMatchObject({ source: '替换 🧠\r\n\r\n# 新标题\r\n' });
    act(() => { undo(editor); }); expect(store.getState().draft?.content).toMatchObject({ source: original });
    expect(input.value).toBe(editor.state.doc.toString());
    act(() => { const from = editor.state.doc.toString().indexOf('中文'); editor.dispatch({ selection: { anchor: from, head: from + 2 } }); });
    fireEvent.click(screen.getByRole('button', { name: '加粗' }));
    expect(store.getState().draft?.content).toMatchObject({ source: original.replace('中文', '**中文**') });
    expect(input).toHaveFocus();
  });

  it('retains the native node through display modes, blocks changes during composition and honors readonly', async () => {
    const { input, editor, store, settings, rerender } = await compatible('# 标题\r\n\r\n正文\r\n');
    act(() => { editor.dispatch({ selection: { anchor: editor.state.doc.toString().indexOf('正文') + 1 } }); input.focus(); });
    const selection = editor.state.selection.toJSON(), original = store.getState().draft?.content;
    for (const mode of ['即时编辑', '源码', '分栏', '即时编辑']) {
      fireEvent.click(screen.getByRole('button', { name: mode }));
      expect(screen.getByRole('textbox', { name: '笔记正文' })).toBe(input);
      expect(editor.state.selection.toJSON()).toEqual(selection); await waitFor(() => expect(input).toHaveFocus());
    }
    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: '正文nihao' }, isComposing: true });
    fireEvent.click(screen.getByRole('button', { name: '源码' }));
    expect(editor.dom).toHaveClass('cm-native-live'); expect(input.value).toBe('正文nihao');
    fireEvent.input(input, { target: { value: '正文' }, isComposing: true }); fireEvent.compositionEnd(input, { data: '' });
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    expect(store.getState().draft?.content).toEqual(original); expect(undoDepth(editor.state)).toBe(0);
    rerender(<MarkdownSourceEditor store={store} settings={settings} disabled />);
    expect(input.readOnly).toBe(true); expect(editor.state.readOnly).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '加粗' })); expect(store.getState().draft?.content).toEqual(original);
  });
});
