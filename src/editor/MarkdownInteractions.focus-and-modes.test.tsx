// @vitest-environment jsdom
import { compatible } from './MarkdownInteractions.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,fireEvent,screen,waitFor } from '@testing-library/react';

import { describe,expect,it } from 'vitest';

import { undo,undoDepth } from '@codemirror/commands';

import { MarkdownSourceEditor } from './MarkdownSourceEditor';

import { MemoryDrafts } from '../test/memoryDrafts';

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
