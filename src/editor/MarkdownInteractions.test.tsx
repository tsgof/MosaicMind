// @vitest-environment jsdom
import { show } from './MarkdownInteractions.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,createEvent,fireEvent,render,screen,waitFor } from '@testing-library/react';

import { expect,it,vi } from 'vitest';

import { EditorView } from '@codemirror/view';

import { redo,undo,undoDepth } from '@codemirror/commands';

import { markdownContent } from '../domain/noteContent';

import { MemoryDrafts } from '../test/memoryDrafts';

import { NoteHistoryControl } from '../NoteHistoryPanel';

import { markdownEditor } from '../application/editorPort';

import type { HistoryBackend,HistoryDetail } from '../domain/noteHistory';

it('uses toolbar dropdowns on the same source selection and keeps one undo across modes', async () => {
  const { editor, body, store, settings } = await show('目标\r\n\r\n原文  \r\n');
  act(() => editor.dispatch({ selection: { anchor: 0, head: 2 } }));
  fireEvent.click(screen.getByRole('button', { name: 'Aa 文字与底色' }));
  fireEvent.click(screen.getByRole('button', { name: '颜色 #004D99' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '!!#004d99 目标!!\r\n\r\n原文  \r\n' });
  expect(undoDepth(editor.state)).toBe(1);
  for (const name of ['即时编辑', '源码', '分栏']) fireEvent.click(screen.getByRole('button', { name }));
  expect(EditorView.findFromDOM(body)).toBe(editor);
  act(() => undo(editor)); expect(store.getState().draft!.content).toMatchObject({ source: '目标\r\n\r\n原文  \r\n' });
  fireEvent.click(screen.getByRole('button', { name: '文字格式' }));
  fireEvent.click(screen.getByRole('button', { name: '3 级标题' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '### 目标\r\n\r\n原文  \r\n' });
  act(() => undo(editor));
  await act(async () => { await settings.getState().change({ indentSize: 3 }); });
  fireEvent.click(screen.getByRole('button', { name: '增加缩进' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '   目标\r\n\r\n原文  \r\n' });
});

it('closes toolbar options with Escape and blocks formatting during composition or preview', async () => {
  const { body, editor, store } = await show('输入');
  const colors = screen.getByRole('button', { name: 'Aa 文字与底色' });
  fireEvent.click(colors); const blue = screen.getByRole('button', { name: '颜色 #004D99' });
  fireEvent.keyDown(blue, { key: 'Escape' }); expect(colors).toHaveFocus(); expect(screen.queryByRole('button', { name: '颜色 #004D99' })).toBeNull();
  fireEvent.click(colors); fireEvent.compositionStart(body); fireEvent.click(screen.getByRole('button', { name: '颜色 #004D99' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '输入' });
  fireEvent.compositionEnd(body);
  await waitFor(() => expect(store.getState().session!.composing).toBe(false));
  act(() => editor.dispatch({ selection: { anchor: 0, head: 2 } }));
  fireEvent.click(screen.getByRole('button', { name: '阅读预览' }));
  expect(colors).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '页面与阅读' }));
  expect(screen.getByLabelText('阅读增强')).toBeEnabled();
  fireEvent.keyDown(screen.getByLabelText('阅读增强'), { key: 'Escape' });
  expect(screen.queryByRole('button', { name: '增加缩进' })).not.toBeInTheDocument();
  expect(EditorView.findFromDOM(body)).toBe(editor); expect(undoDepth(editor.state)).toBe(0);
});

it('changes and resets selected text color without nesting unsupported markers', async () => {
  const { editor, store } = await show('目标\r\n');
  act(() => editor.dispatch({ selection: { anchor: 0, head: 2 } }));
  const aa = screen.getByRole('button', { name: 'Aa 文字与底色' });
  fireEvent.click(aa);
  fireEvent.click(screen.getByRole('button', { name: '颜色 #004D99' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '!!#004d99 目标!!\r\n' });
  fireEvent.click(screen.getByRole('button', { name: '背景' }));
  fireEvent.click(screen.getByRole('button', { name: '颜色 #FFE6CC' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '!!#004d99 !!!#ffe6cc 目标!!!!!\r\n' });
  fireEvent.click(screen.getByRole('button', { name: '清除颜色' }));
  expect(store.getState().draft!.content).toMatchObject({ source: '目标\r\n' });
  act(() => undo(editor));
  expect(store.getState().draft!.content).toMatchObject({ source: '!!#004d99 !!!#ffe6cc 目标!!!!!\r\n' });
});

it.each(['standard', 'compatible'] as const)('changes the default text color without a selection or source edits in %s input and reading preview', async inputMode => {
  const original = '# 标题\r\n\r\n正文目标\r\n';
  const { editor, settings, store } = await show(original);
  await act(async () => { await settings.getState().load(); await settings.getState().change({ inputMode }); });
  for (const mode of ['分栏', '即时编辑', '阅读预览']) {
    act(() => editor.dispatch({ selection: { anchor: 0 } }));
    fireEvent.click(screen.getByRole('button', { name: mode }));
    await act(async () => { await settings.getState().change({ textColor: '#ff0000' }); });
    expect(settings.getState().value.textColor).toBe('#ff0000');
    expect(store.getState().draft!.content).toMatchObject({ source: original });
    expect(undoDepth(editor.state)).toBe(0);
    expect(document.querySelector('.markdown-document')).toHaveStyle({ '--editor-plate-override': '#ff0000' });
    await act(async () => { await settings.getState().change({ textColor: null }); });
    expect(settings.getState().value.textColor).toBeNull();
    if (mode === '阅读预览') fireEvent.click(screen.getByRole('button', { name: '源码' }));
  }
});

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
