// @vitest-environment jsdom
import { show } from './MarkdownInteractions.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,fireEvent,waitFor } from '@testing-library/react';

import { describe,expect,it,vi } from 'vitest';

import { EditorView } from '@codemirror/view';

import { redo,undo,undoDepth } from '@codemirror/commands';

import { RepositoryError } from '../domain/notes';

import { nativeExportFiles } from '../services/documentExport';

import { MemoryDrafts } from '../test/memoryDrafts';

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
