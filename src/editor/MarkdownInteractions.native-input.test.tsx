// @vitest-environment jsdom
import { compatible,find,readyResource } from './MarkdownInteractions.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,fireEvent,screen,waitFor } from '@testing-library/react';

import { describe,expect,it,vi } from 'vitest';

import { EditorView } from '@codemirror/view';
import { foldEffect } from '@codemirror/language';

import { redo,undo,undoDepth } from '@codemirror/commands';

import { MarkdownSourceEditor } from './MarkdownSourceEditor';

import { MemoryDrafts } from '../test/memoryDrafts';

import { needsNativeMarkdownInput } from './nativeMarkdownInput';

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

  it('does not save raw preedit when WebView2 ends composition before a blocked fold press', async () => {
    const source = 'Outside text.\n\n```js\nHidden code\n```\n';
    const { input, editor, store } = await compatible(source);
    const caret = 'Outside text.'.length;
    act(() => {
      editor.dispatch({ selection: { anchor: caret }, effects: foldEffect.of({
        from: source.indexOf('```js') + '```js'.length, to: source.lastIndexOf('```') + 3,
      }) });
      input.focus();
    });
    const control = editor.dom.querySelector('.cm-foldPlaceholder')!;
    expect(control).toBeInTheDocument();
    const before = store.getState().draft!.content;
    act(() => {
      fireEvent.compositionStart(input);
      fireEvent.input(input, { target: { value: "Outside text.ni'hao" }, inputType: 'insertCompositionText', isComposing: true });
      fireEvent.compositionEnd(input, { data: "ni'hao" });
      fireEvent.pointerDown(control);
      fireEvent.click(control);
    });
    await waitFor(() => expect(store.getState().session!.composing).toBe(false));
    expect(editor.state.doc.toString()).toBe(source);
    expect(store.getState().draft!.content).toEqual(before);
    expect(input.selectionStart).toBe(caret);
    expect(editor.dom.querySelector('.cm-foldPlaceholder')).toBeInTheDocument();
  });

  it('undoes a complete native composition without removing an earlier typing group', async () => {
    const { input, editor, store } = await compatible('原文\r\n');
    act(() => {
      input.focus(); input.value = '原文\na'; input.setSelectionRange(4, 4);
      fireEvent.input(input, { inputType: 'insertText', data: 'a' });
    });
    // Advance the history clock beyond its normal grouping interval, without
    // replacing the editor, its history or real composition flush timers.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    try {
      act(() => {
        fireEvent.compositionStart(input);
        input.value = '原文\na你好'; input.setSelectionRange(6, 6);
        fireEvent.input(input, { inputType: 'insertCompositionText', isComposing: true });
        fireEvent.compositionEnd(input, { data: '你好' });
      });
      await waitFor(() => expect(store.getState().session!.composing).toBe(false));
      expect(store.getState().draft!.content).toMatchObject({ source: '原文\r\na你好' });
      fireEvent.keyDown(input, { key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(input.value).toBe('原文\na');
      expect(store.getState().draft!.content).toMatchObject({ source: '原文\r\na' });
      act(() => { redo(editor); });
      expect(input.value).toBe('原文\na你好');
    } finally { clock.mockRestore(); }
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
