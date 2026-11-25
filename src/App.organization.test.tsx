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

import { isolateHistory,undoDepth } from '@codemirror/commands';

import { markdownSources } from './test/fixtures/noteFidelity';

import type { ExplorerRepository } from './repositories/explorerRepository';

import { createViewWorkspaceStore } from './state/viewWorkspace';

import { markdownContent } from './domain/noteContent';

describe('desktop workspace UI', () => {

  it('T6 retains the same editor, draft, selection and history through pagination and organization filters', async () => {
    const repository = new UiRepository();
    for (let i = 0; i < 35; i++) await repository.create({ title: '文档 ' + i, content: markdownContent('已保存 🧩') });
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().setProjectId(null);
    const note = store.getState().notes[0]!;
    await store.getState().openNote(note.id);
    const knowledge = vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] });
    render(<App store={store} explorer={{ listKnowledgeForSource: knowledge } as unknown as ExplorerRepository} />);
    const editor = EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))!;
    const list = vi.spyOn(repository, 'listPage');
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: ' 未保存独有词' }, selection: { anchor: 2, head: 5 }, annotations: isolateHistory.of('full') }));
    const draft = store.getState().draft, selection = editor.state.selection, depth = undoDepth(editor.state);
    expect(list).not.toHaveBeenCalled();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '加载更多笔记' }));
    await screen.findByText('已到末页 · 本次已加载 35 条');
    await user.click(screen.getByRole('button', { name: '新建文件夹' }));
    await user.type(screen.getByRole('textbox', { name: '文件夹名称' }), '写作');
    await user.click(screen.getByRole('button', { name: '保存文件夹' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const folderId = store.getState().folders[0]!.id;
    await menuCommand('移动到文件夹…');
    await user.selectOptions(screen.getByRole('combobox', { name: '当前文档文件夹' }), folderId);
    await user.click(screen.getByRole('button', { name: '收藏文档' }));
    await user.click(screen.getByRole('button', { name: '完成' }));
    await user.click(screen.getByRole('checkbox', { name: '仅收藏' }));
    await user.type(screen.getByRole('textbox', { name: '搜索笔记' }), '未保存独有词');
    const results = within(screen.getByRole('region', { name: '笔记列表' }));
    expect(await results.findByText('没有符合条件的笔记。')).toBeVisible();
    expect(results.getByText(/搜索已保存的标题/)).toBeVisible();
    expect(EditorView.findFromDOM(screen.getByRole('textbox', { name: '笔记正文' }))).toBe(editor);
    expect(editor.state.selection).toBe(selection);
    expect(undoDepth(editor.state)).toBe(depth);
    expect(store.getState().draft).toBe(draft);
    expect(knowledge).not.toHaveBeenCalled();
    expect(store.getState().active!.revision).toBe(1);
    store.getState().dispose();
  });

  it('T6 shows a localized broken record separately from a failed query and supports retry', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository);
    const good = await repository.create({ title: '正常笔记', content: markdownContent('good') });
    await store.getState().setProjectId(null);
    store.setState({ notes: [{ ...good, format: 'unknown', issue: '记录损坏；原始数据已保留。' }] });
    render(<App store={store} />);
    expect(screen.getByText(/记录损坏/)).toBeVisible();
    expect(screen.getByText('记录 ID：' + good.id)).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '重试打开记录' }));
    await screen.findByRole('textbox', { name: '笔记正文' });
    vi.spyOn(repository, 'listPage').mockRejectedValueOnce(new Error('sensitive body'));
    await act(() => store.getState().refresh());
    expect(screen.getByText(/笔记列表查询失败/)).toBeVisible();
    expect(screen.queryByText('sensitive body')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重试列表' }));
    await screen.findByRole('button', { name: '正常笔记' });
    store.getState().dispose();
  });

  it('T6 isolates Ctrl+K from input fields, folder dialogs and simulated composition', async () => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository);
    await store.getState().setProjectId(null); await store.getState().createNote();
    render(<App store={store} />);
    await userEvent.type(within(screen.getByRole('tablist', { name: '已打开文档' })).getByRole('tab', { selected: true }), '{F2}');
    const title = screen.getByRole('textbox', { name: '新文档名称' });
    title.focus(); fireEvent.keyDown(title, { key: 'k', ctrlKey: true }); expect(title).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: '取消' }));
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    body.focus(); fireEvent.keyDown(body, { key: 'k', ctrlKey: true, isComposing: true }); expect(body).toHaveFocus();
    fireEvent.compositionStart(body); fireEvent.keyDown(body, { key: 'k', ctrlKey: true }); expect(body).toHaveFocus(); fireEvent.compositionEnd(body);
    await userEvent.click(screen.getByRole('button', { name: '新建文件夹' }));
    const name = screen.getByRole('textbox', { name: '文件夹名称' });
    fireEvent.keyDown(name, { key: 'k', ctrlKey: true }); expect(name).toHaveFocus();
    store.getState().dispose();
  });

  it('retains editor instance, exact source/metadata, selection and undo through preview updates, modes and receipts', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const content = { format: 'markdown' as const, schemaVersion: 1 as const, source: markdownSources[5], textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
    const note = await repository.create({ title: 'metadata title', content });
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().openNote(note.id);
    const knowledge = vi.fn().mockRejectedValueOnce(new Error('fixture offline')).mockResolvedValue({ entities: [], relations: [], evidence: [] });
    render(<App store={store} explorer={{ listKnowledgeForSource: knowledge } as unknown as ExplorerRepository} />);
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    const editor = EditorView.findFromDOM(body)!;
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: '\n\n## 实时预览\n' }, selection: { anchor: 4, head: 8 }, annotations: isolateHistory.of('full') }));
    const expected = { ...content, source: content.source + '\r\n\r\n## 实时预览\r\n' };
    expect(store.getState().draft?.content).toEqual(expected);
    const selection = editor.state.selection;
    const depth = undoDepth(editor.state);
    await screen.findByRole('heading', { name: '实时预览' });
    for (const mode of ['阅读预览', '源码', '分栏', '即时编辑', '阅读预览', '源码']) {
      const display = within(screen.getByRole('group', { name: 'Markdown 显示方式' })).getByRole('button', { name: mode });
      await act(async () => { fireEvent.click(display); });
      expect(display).toHaveAttribute('aria-pressed', 'true');
      expect(EditorView.findFromDOM(body)).toBe(editor);
      expect(editor.state.selection.eq(selection)).toBe(true);
      expect(undoDepth(editor.state)).toBe(depth);
      expect(store.getState().draft?.content).toEqual(expected);
    }
    await act(async () => { await store.getState().save(); });
    expect((await repository.get(note.id)).content).toEqual(expected);
    expect(EditorView.findFromDOM(body)).toBe(editor);
    expect(editor.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(editor.state)).toBe(depth);
    expect(knowledge).not.toHaveBeenCalled();
    const menu = screen.getByRole('button', { name: '文件' });
    await user.click(menu);
    await user.click(screen.getByRole('menuitem', { name: '文档详情…' }));
    const details = screen.getByRole('dialog', { name: '文档详情' });
    expect(await within(details).findByRole('alert')).toHaveTextContent('关联知识与来源证据读取失败');
    await user.click(within(details).getByRole('button', { name: '重试读取' }));
    expect(await within(details).findByRole('heading', { name: '来源证据' })).toBeVisible();
    expect(knowledge.mock.calls).toEqual([[null, 'note', note.id], [null, 'note', note.id]]);
    await user.click(within(details).getByRole('button', { name: '关闭' }));
    expect(menu).toHaveFocus();
    await act(async () => screen.getByRole('button', { name: '撤销编辑' }).click());
    expect(store.getState().draft?.content).toEqual(content);
    await act(async () => screen.getByRole('button', { name: '重做编辑' }).click());
    expect(store.getState().draft?.content).toEqual(expected);
    store.getState().dispose();
  });

  it.each(['dirty', 'error', 'saving'] as const)('retains real CodeMirror source, selection and undo across graph views while %s', async status => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const knowledge = vi.fn().mockResolvedValue({ entities: [], relations: [], evidence: [] });
    const explorer = { listKnowledgeForSource: knowledge } as unknown as ExplorerRepository;
    render(<App store={store} explorer={explorer} viewStore={createViewWorkspaceStore(explorer)} />);
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    const editor = EditorView.findFromDOM(body)!;
    expect(editor).toBeTruthy();
    act(() => editor.dispatch({ changes: { from: 0, insert: markdownSources[0] }, selection: { anchor: 4 } }));
    let release!: () => void;
    let pending: Promise<boolean> | undefined;
    if (status === 'error') {
      vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk failure'));
      await act(async () => { await store.getState().save(); });
    }
    if (status === 'saving') {
      const original = repository.save.bind(repository);
      vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => { await new Promise<void>(resolve => { release = resolve; }); return original(...args); });
      await act(async () => { pending = store.getState().save(); await Promise.resolve(); });
    }
    const history = undoDepth(editor.state);
    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    await user.click(screen.getByRole('tab', { name: '文档' }));
    expect(screen.getByRole('textbox', { name: '笔记正文' })).toBe(body);
    expect(editor.state.doc.toString()).toBe(markdownSources[0]);
    expect(editor.state.selection.main.anchor).toBe(4);
    expect(undoDepth(editor.state)).toBe(history);
    act(() => editor.dispatch({ changes: { from: editor.state.doc.length, insert: '后续输入' }, annotations: isolateHistory.of('full') }));
    if (pending) await act(async () => { release(); await pending; });
    await act(async () => { await store.getState().save(); });
    expect((await repository.get(store.getState().active!.id)).content).toMatchObject({ format: 'markdown', source: markdownSources[0] + '后续输入' });
    expect(EditorView.findFromDOM(body)).toBe(editor);
    expect(knowledge).not.toHaveBeenCalled();
    expect(undoDepth(editor.state)).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: '撤销编辑' }));
    expect(store.getState().draft?.content).toMatchObject({ source: markdownSources[0] });
    await user.click(screen.getByRole('button', { name: '重做编辑' }));
    expect(store.getState().draft?.content).toMatchObject({ source: markdownSources[0] + '后续输入' });
    store.getState().dispose();
  });

  it.each(['dirty', 'error', 'saving'] as const)('restores the visible draft after a graph round trip while %s', async status => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    const legacy = await repository.create({ title: '', content: richTextFixture() });
    await store.getState().openNote(legacy.id);
    const source = '未保存中文 🧩 正文';
    let release!: () => void;
    if (status === 'error') vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk failure'));
    if (status === 'saving') {
      const original = repository.save.bind(repository);
      vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => {
        await new Promise<void>(resolve => { release = resolve; });
        return original(...args);
      });
    }
    const explorer = explorerStub();
    render(<App store={store} explorer={explorer} viewStore={createViewWorkspaceStore(explorer)} />);
    const initialBody = await screen.findByRole('textbox', { name: '笔记正文' });
    await user.click(initialBody);
    await user.keyboard(source);
    let pending: Promise<boolean> | undefined;
    if (status === 'error') await act(async () => { await store.getState().save(); });
    if (status === 'saving') await act(async () => { pending = store.getState().save(); await Promise.resolve(); });
    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    await user.click(screen.getByRole('tab', { name: '文档' }));
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    expect(body.textContent).toBe(source);
    await user.click(body);
    const range = document.createRange();
    range.selectNodeContents(body);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    await user.keyboard('后续');
    const visible = body.textContent;
    expect(visible?.replace('后续', '')).toBe(source);
    if (pending) await act(async () => { release(); await pending; });
    await act(async () => { await store.getState().save(); });
    expect((await repository.get(store.getState().active!.id)).plainText).toBe(visible);
    store.getState().dispose();
  });

  it('manages navigation and real settings, exposing no simulated synchronization', async () => {
    const user = userEvent.setup(), repository = new UiRepository(), store = createWorkspaceStore(repository);
    render(<App store={store} />);
    expect(screen.getByRole('tab', { name: '知识图谱' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '隐藏导航' }));
    expect(screen.getByRole('button', { name: '显示导航' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('当前内容检视器')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /检视器/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '已同步' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '设置' }));
    expect(screen.getByRole('dialog', { name: '工作台设置' })).toBeVisible();
    store.getState().dispose();
  });
});
