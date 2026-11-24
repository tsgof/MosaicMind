// @vitest-environment jsdom
import { find,show } from './MarkdownInteractions.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,fireEvent,screen,waitFor,within } from '@testing-library/react';

import { describe,expect,it,vi } from 'vitest';

import { EditorView } from '@codemirror/view';

import { redo,undo,undoDepth } from '@codemirror/commands';

import { MarkdownSourceEditor } from './MarkdownSourceEditor';

import { EditorSelection } from '@codemirror/state';

import { MemoryDrafts } from '../test/memoryDrafts';

describe('selection, settings, TOC and input boundaries', () => {

  it('toggles code line numbers without replacing the editor or changing its draft and history', async () => {
    const { editor, body, settings, store } = await show('```js\r\nconst a = 1;\r\n```\r\n');
    const draft = structuredClone(store.getState().draft), selection = editor.state.selection.toJSON(), depth = undoDepth(editor.state);
    fireEvent.click(screen.getByRole('button', { name: '页面与阅读' }));
    const toggle = screen.getByRole('checkbox', { name: '代码块行号' });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(settings.getState().value.codeLineNumbers).toBe(true));
    expect(toggle).toBeChecked();
    expect(EditorView.findFromDOM(body)).toBe(editor);
    expect(editor.state.selection.toJSON()).toEqual(selection);
    expect(undoDepth(editor.state)).toBe(depth);
    expect(store.getState().draft).toEqual(draft);
  });

  it('edits, searches, locates and saves in live mode with shared source, history and readonly guards', async () => {
    const original = '# 标题 🧩\r\n\r\n正文 **保留**\r\n\r\n- [ ] 检查\r\n\r\n';
    const { editor, store, body, save, settings, rerender } = await show(original, undefined, crypto.randomUUID());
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
    fireEvent.keyDown(screen.getByLabelText('替换为'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '展开文档目录' }));
    await waitFor(() => expect(screen.getByRole('navigation', { name: '当前文档目录' })).toHaveAttribute('aria-busy', 'false'));
    fireEvent.click(await screen.findByRole('button', { name: '标题 🧩' })); await waitFor(() => expect(editor.state.selection.main.head).toBe(0));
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
    act(() => screen.getByRole('button', { name: '页面与阅读' }).dispatchEvent(controlMouse));
    fireEvent.click(screen.getByRole('button', { name: '页面与阅读' }));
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
    expect(screen.queryByLabelText('笔记标题')).not.toBeInTheDocument();
    act(() => { store.getState().edit({ ...store.getState().draft!, title: '# 只是元数据标题' }); });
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
    const { editor, store, content } = await show(original, undefined, crypto.randomUUID()); expect(screen.getByRole('button', { name: '展开文档目录' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: '展开文档目录' }));
    const nav = screen.getByRole('navigation', { name: '当前文档目录' });
    await waitFor(() => expect(within(nav).getAllByRole('button', { name: '同名' })).toHaveLength(2));
    const second = within(nav).getAllByRole('button')[1]!; const depth = undoDepth(editor.state);
    await waitFor(() => expect(nav).toHaveAttribute('aria-busy', 'false'));
    fireEvent.click(second); await waitFor(() => expect(editor.state.selection.main.head).toBe(editor.state.doc.line(3).from));
    expect(store.getState().draft?.content).toEqual(content); expect(undoDepth(editor.state)).toBe(depth);
    act(() => { editor.dispatch({ changes: { from: 0, insert: 'prefix ' }, selection: { anchor: 2 } }); second.click(); });
    expect(editor.state.selection.main.head).toBe(2);
    expect(await screen.findByText('当前 Markdown 导航正在更新或编辑器未挂载。')).toBeInTheDocument();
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
      expect(screen.queryByRole('search')).not.toBeInTheDocument(); expect(body).toHaveFocus();
      find(body, true);
      fireEvent.keyDown(screen.getByLabelText('替换为'), { key: 'Escape' }); fireEvent.click(screen.getByRole('button', { name: '阅读预览' }));
      expect(screen.queryByRole('button', { name: '加粗' })).not.toBeInTheDocument();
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
