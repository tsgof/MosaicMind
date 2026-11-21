// @vitest-environment jsdom
import { UiRepository,explorerStub,menuCommand } from './App.fixtures';
// @vitest-environment jsdom
import { richTextFixture } from './test/fixtures/noteFidelity';

import '@testing-library/jest-dom/vitest';

import { act,fireEvent,render,screen,waitFor,within } from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import { describe,expect,it,vi } from 'vitest';

import { App } from './App';

import { createWorkspaceStore } from './state/workspace';

import { EditorView } from '@codemirror/view';

import { undoDepth } from '@codemirror/commands';

import { createViewWorkspaceStore } from './state/viewWorkspace';

import { markdownContent } from './domain/noteContent';

import { RepositoryError } from './domain/notes';

import type { MarkdownFilePort } from './services/markdownImport';
describe('desktop workspace UI', () => {

  it('opens multi-format Markdown export from the current-document menu', async () => {
    const store = createWorkspaceStore(new UiRepository(), 60000);
    await store.getState().createNote();
    render(<App store={store}/>);

    await menuCommand('转换为其他格式…', '导出当前文档');
    const dialog = screen.getByRole('dialog', { name: '导出 Markdown 文档' });
    expect(dialog).toBeVisible();
    const format = within(dialog).getByRole('combobox', { name: '转换格式' });
    expect(within(format).getAllByRole('option')).toHaveLength(12);
    await userEvent.selectOptions(format, 'docx');
    expect(format).toHaveValue('docx');
    await userEvent.selectOptions(format, 'epub');
    expect(format).toHaveValue('epub');
    expect(within(dialog).getByRole('button', { name: '转换并导出' })).toBeDisabled();
    store.getState().dispose();
  });

  it('opens an existing document by Ctrl+O, preserves focus on cancellation and closes without deletion', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    const second = await repository.create({ title: '选择目标', content: markdownContent('目标正文') });
    await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store}/>);
    const body = screen.getByRole('textbox', { name: '笔记正文' }), editor = EditorView.findFromDOM(body)!;
    act(() => editor.dispatch({ changes: { from: 0, insert: '保留草稿' }, selection: { anchor: 2 } }));
    const session = store.getState().session, depth = undoDepth(editor.state), user = userEvent.setup();
    body.focus(); await user.keyboard('{Control>}o{/Control}');
    expect(screen.getByRole('dialog', { name: '打开工作区文档' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(body).toHaveFocus(); expect(store.getState().session).toBe(session); expect(undoDepth(editor.state)).toBe(depth);
    await user.keyboard('{Control>}o{/Control}');
    await user.click(await within(screen.getByRole('dialog', { name: '打开工作区文档' })).findByRole('button', { name: /选择目标/ }));
    await waitFor(() => expect(store.getState().active?.id).toBe(second.id));
    expect(repository.records.size).toBe(2);
    screen.getByRole('textbox', { name: '笔记正文' }).focus(); await user.keyboard('{Control>}w{/Control}');
    await waitFor(() => expect(store.getState().session).toBe(session));
    expect(store.getState().documentTabs.map(tab => tab.note.id)).not.toContain(second.id);
    expect(repository.records.size).toBe(2);
    store.getState().dispose();
  });

  it('uses menu keyboard navigation and leaves hidden documents unavailable in knowledge views', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const explorer = explorerStub(); render(<App store={store} explorer={explorer} viewStore={createViewWorkspaceStore(explorer)}/>);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '文件' }));
    expect(screen.getByRole('menuitem', { name: '新建文档' })).toHaveFocus();
    const recent = screen.getByRole('menuitem', { name: '最近打开' }); recent.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('menu', { name: '最近打开' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('menu', { name: '最近打开' })).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}'); expect(recent).toHaveFocus();
    expect(screen.queryByRole('menu', { name: '最近打开' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}'); expect(screen.getByRole('button', { name: '文件' })).toHaveFocus();
    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    await user.click(screen.getByRole('button', { name: '文件' }));
    expect(screen.getByRole('menuitem', { name: '保存当前文档' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: '重命名…' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}'); store.getState().dispose();
  });

  it('creates an explicit lossy Markdown copy while leaving the legacy session and draft untouched', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    const legacy = await repository.create({ title: '旧文档', content: richTextFixture('原始文字') });
    await store.getState().setProjectId(null); await store.getState().openNote(legacy.id);
    render(<App store={store}/>); await screen.findByRole('textbox', { name: '笔记正文' });
    const session = store.getState().session, draft = store.getState().draft;
    await menuCommand('新建 Markdown 副本…');
    const dialog = screen.getByRole('dialog', { name: '新建 Markdown 副本' });
    expect(within(dialog).getByRole('button', { name: '确认创建副本' })).toBeDisabled();
    const user = userEvent.setup();
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: '确认创建副本' }));
    await waitFor(() => expect(store.getState().copyTask?.note?.content.format).toBe('markdown'));
    expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft);
    expect((await repository.get(legacy.id)).content.format).toBe('tiptap'); expect(repository.records.size).toBe(2);
    store.getState().dispose();
  });

  it('blocks Enter and global commands during simulated rename composition, then saves only on confirmation', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote(); render(<App store={store}/>);
    await menuCommand('重命名…');
    const input = screen.getByRole('textbox', { name: '新文档名称' });
    fireEvent.compositionStart(input); fireEvent.change(input, { target: { value: '中文名称' } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, isComposing: true }); fireEvent.submit(input.closest('form')!);
    expect(store.getState().draft?.title).toBe(''); expect(repository.records.size).toBe(1);
    fireEvent.keyDown(input, { key: 'n', ctrlKey: true }); expect(repository.records.size).toBe(1);
    fireEvent.compositionEnd(input);
    await userEvent.click(screen.getByRole('button', { name: '保存名称' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getState().active?.title).toBe('中文名称'); store.getState().dispose();
  });

  it.each([false, true])('protects the legacy draft during simulated composition after switching legacy documents=%s', async switched => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    const legacy = await repository.create({ title: '旧文档候选输入', content: richTextFixture('起始') });
    const previous = switched ? await repository.create({ title: '上一份旧文档', content: richTextFixture('上一份') }) : legacy;
    await store.getState().openNote(previous.id); render(<App store={store}/>);
    await screen.findByRole('textbox', { name: '笔记正文' });
    if (switched) await act(async () => store.getState().openNote(legacy.id));
    const body = await screen.findByRole('textbox', { name: '笔记正文' });
    fireEvent.compositionStart(body);
    act(() => store.getState().edit({ ...store.getState().draft!, content: richTextFixture('尚在候选输入') }));
    expect(store.getState().session?.composing).toBe(true);
    expect(await store.getState().save(true)).toBe(false);
    expect(store.getState().captureCopy()).toBeNull();
    await act(async () => store.getState().closeNote());
    expect(store.getState().active?.id).toBe(legacy.id);
    expect((await repository.get(legacy.id)).content).toEqual(legacy.content);
    fireEvent.compositionEnd(body);
    await waitFor(() => expect(store.getState().session?.composing).toBe(false));
    await act(async () => { expect(await store.getState().save(true)).toBe(true); });
    expect((await repository.get(legacy.id)).content).toEqual(richTextFixture('尚在候选输入'));
    store.getState().dispose();
  });

  it.each(['dirty', 'saving', 'failure', 'conflict'])('T7 imports via UI while current body is %s, keeping the actual CM instance, draft, selection, scroll and history', async phase => {
    const repository = new UiRepository();
    const files: MarkdownFilePort = { pick: vi.fn(async () => [{ token: 'one', name: '中文 🧩.md', label: '1 · 中文 🧩.md', size: 60 }]), read: vi.fn(async () => '\uFEFF# 导入\r\n\t保留 🧩  \r\n'), release: vi.fn(async () => undefined) };
    const store = createWorkspaceStore(repository, 60000, files); await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store} />);
    const editor = EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))!;
    act(() => editor.dispatch({ changes: { from: 0, insert: '未保存 🧩\n'.repeat(60) }, selection: { anchor: 3, head: 7 } }));
    editor.scrollDOM.scrollTop = 40;
    const session = store.getState().session, draft = store.getState().draft, selection = editor.state.selection, depth = undoDepth(editor.state), scroll = editor.scrollDOM.scrollTop;
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    const originalSave = repository.save.bind(repository);
    const save = vi.spyOn(repository, 'save').mockImplementation(async (...args) => {
      if (phase === 'saving') await gate;
      if (phase === 'failure' || phase === 'conflict') throw new RepositoryError(phase === 'failure' ? 'storage' : 'conflict', '测试保存受阻');
      return originalSave(...args);
    });
    let saving: Promise<boolean> | null = null;
    if (phase !== 'dirty') await act(async () => { saving = store.getState().save(); if (phase !== 'saving') await saving; });
    const payload = save.mock.calls[0] ? structuredClone(save.mock.calls[0]) : null;
    await menuCommand('Markdown 文档…', '从磁盘导入');
    await screen.findByRole('dialog', { name: '导入 Markdown 文档' });
    expect(screen.getByText(/目标已固定/)).toHaveTextContent('未归属内容');
    fireEvent.click(screen.getByRole('button', { name: '确认导入' }));
    await screen.findByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' });
    expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft);
    expect(EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))).toBe(editor);
    expect(editor.state.selection).toBe(selection); expect(undoDepth(editor.state)).toBe(depth); expect(editor.scrollDOM.scrollTop).toBe(scroll);
    const item = store.getState().markdownImport.getState().items[0]!;
    expect((await repository.get(item.documentId!)).content).toEqual({ format: 'markdown', schemaVersion: 1, source: '# 导入\r\n\t保留 🧩  \r\n', textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } });
    if (phase === 'saving') {
      fireEvent.click(screen.getByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' }));
      expect(store.getState().session).toBe(session);
      release(); await act(async () => { await saving; });
      await waitFor(() => expect(store.getState().active?.id).toBe(item.documentId));
    }
    if (phase === 'failure' || phase === 'conflict') {
      fireEvent.click(screen.getByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' }));
      await screen.findByText(/打开结果失败/); expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft);
      if (phase === 'failure') expect(save.mock.calls.at(-1)).toEqual(payload);
    } else if (phase !== 'saving') {
      fireEvent.click(screen.getByRole('button', { name: '打开导入文档 1 · 中文 🧩.md' }));
      await waitFor(() => expect(store.getState().active?.id).toBe(item.documentId));
    }
    store.getState().dispose();
  });

  it('T7 native selection cancellation leaves the current draft and UI untouched; material import remains a separate working entry', async () => {
    const repository = new UiRepository();
    const files: MarkdownFilePort = { pick: async () => [], read: vi.fn(), release: async () => undefined };
    const store = createWorkspaceStore(repository, 60000, files); await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store} library={{ listAssets: vi.fn().mockResolvedValue([]) } as never} />); const draft = store.getState().draft;
    await menuCommand('Markdown 文档…', '从磁盘导入'); await waitFor(() => expect(store.getState().markdownImport.getState().phase).toBe('idle'));
    expect(store.getState().draft).toBe(draft); expect(repository.records.size).toBe(1); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!, clicked = vi.spyOn(input, 'click');
    await menuCommand('素材…', '从磁盘导入'); expect(clicked).toHaveBeenCalledOnce(); store.getState().dispose();
  });
});
