// @vitest-environment jsdom
import { UiRepository,menuCommand } from './App.fixtures';
// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';

import { act,render,screen,waitFor,within } from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import { describe,expect,it,vi } from 'vitest';

import { createDocumentBackup } from './services/documentBackup';

import { MindmapWorkspace } from './mindmap/workspace';

import { newDocument } from './mindmap/domain';

import type { MindmapRepository } from './mindmap/repository';

import type { BackupSummary,DocumentBackupPort } from './domain/documentBackup';

import { App } from './App';

import { createWorkspaceStore } from './state/workspace';

import { EditorView } from '@codemirror/view';

import { isolateHistory,undoDepth } from '@codemirror/commands';

describe('desktop workspace UI', () => {

  it.each([false, true])('T12 create/preflight/confirm preserve real CodeMirror, dirty source, undo and recoveryHold=%s without saving', async hold => {
    const repository = new UiRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().setProjectId(null); await store.getState().createNote();
    const summary: BackupSummary = { id: crypto.randomUUID(), phase: 'checking', format: 'v3', mindmaps: 2, mindmapHistory: 6, backgrounds: 8, createdAt: new Date().toISOString(), notes: 1, history: 1, resources: 0, trash: 0, bytes: 0, records: 0, external: 0, legacy: false, packageHash: 'a'.repeat(64), mapping: {}, result: null };
    const port: DocumentBackupPort = { begin: vi.fn(async id => ({...summary,id})), record:vi.fn(),check:vi.fn(),finish:vi.fn(async id=>({...summary,id})),confirm:vi.fn(async id=>({id,phase:'restored',result:{committed:true}})),inspect:vi.fn(async()=>[]),cancel:vi.fn(),release:vi.fn() };
    const backups = createDocumentBackup(port); render(<App store={store} backups={backups}/>);
    const body=screen.getByRole('textbox',{name:'笔记正文'}),editor=EditorView.findFromDOM(body)!;
    act(()=>editor.dispatch({changes:{from:0,insert:'\ufeff未提交 e\u0301 🧩  \n'},selection:{anchor:2,head:5},annotations:isolateHistory.of('full')}));
    const session=store.getState().session!,draft=store.getState().draft,selection=editor.state.selection,depth=undoDepth(editor.state);
    act(()=>{session.recoveryHold=hold;store.setState({recoveryHold:hold});});
    const save=vi.spyOn(store.getState(),'save'), committed=structuredClone([...repository.records.values()]);
    const user=userEvent.setup();await menuCommand('本地备份与恢复…');
    await user.click(screen.getByRole('button',{name:'创建本地备份'}));await screen.findByText(/已提交范围备份成功/);
    expect(screen.getByText(/2 份导图/)).toHaveTextContent('导图历史 6 条');
    expect(screen.getByText(/不包含图示白板、笔记或导图未提交草稿/)).toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'结束本次结果'}));
    await user.click(screen.getByRole('button',{name:'选择备份并预检'}));await screen.findByText(/完整性预检通过/);
    await user.click(screen.getByRole('button',{name:'确认恢复为副本'}));await waitFor(()=>expect(backups.getState().phase).toBe('restored'));
    await user.click(screen.getByRole('button',{name:'返回编辑'}));
    expect(save).not.toHaveBeenCalled();expect([...repository.records.values()]).toEqual(committed);
    expect(store.getState().session).toBe(session);expect(store.getState().draft).toBe(draft);expect(store.getState().recoveryHold).toBe(hold);expect(session.recoveryHold).toBe(hold);
    expect(EditorView.findFromDOM(body)).toBe(editor);expect(editor.state.selection).toBe(selection);expect(undoDepth(editor.state)).toBe(depth);
    store.getState().dispose();
  });

  it('refreshes a background restore without opening its panel or replacing protected map drafts', async () => {
    const document = newDocument(null);
    const repository: MindmapRepository = {
      versions: async () => ({ mapId: "", currentRevision: 0, items: [] }), version: async () => { throw Error("not found"); },
      list: vi.fn(async () => ({ items: [], more: false })),
      load: vi.fn(async () => ({ document, revision: 1, deletedAt: null, createdAt: '2026-10-27T00:00:00.000Z', updatedAt: '2026-10-27T00:00:00.000Z' })),
      commit: vi.fn(), receipt: vi.fn(), checkpoint: vi.fn(), checkpoints: vi.fn(async () => []), clearCheckpoint: vi.fn(), view: vi.fn(async () => null), clearRecent: vi.fn(),
    };
    const maps = new MindmapWorkspace(repository);
    await maps.open(document.id);
    const session = maps.get()!;
    const protectedSession = { ...session, phase: 'recoveryHold' as const, edit: { topicId: document.rootId, text: '未提交中文草稿' }, history: [structuredClone(document)] };
    maps.store.setState({ activeId: null, sessions: { [document.id]: protectedSession } });
    const noteStore = createWorkspaceStore(new UiRepository());
    const port: DocumentBackupPort = { begin: vi.fn(), record: vi.fn(), check: vi.fn(), finish: vi.fn(), confirm: vi.fn(), inspect: vi.fn(async () => []), cancel: vi.fn(), release: vi.fn() };
    const backups = createDocumentBackup(port);
    render(<App store={noteStore} mindmaps={maps} backups={backups} />);
    const refresh = vi.spyOn(noteStore.getState(), 'refresh'), version = maps.store.getState().listVersion;
    const id = crypto.randomUUID();
    act(() => backups.setState({ id, phase: 'restored', restores: [{ id, phase: 'restored', result: { committed: true } }] }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(maps.store.getState().listVersion).toBe(version + 1);
    expect(maps.store.getState().sessions[document.id]).toBe(protectedSession);
    expect(repository.commit).not.toHaveBeenCalled();
    act(() => backups.setState({ error: null }));
    expect(refresh).toHaveBeenCalledTimes(1);
    maps.dispose();
  });

  it('validates a backup before confirmation, suppresses shortcuts and restores only after consent', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository);
    const summary: BackupSummary = { id: crypto.randomUUID(), phase: 'checking', format: 'v2', mindmaps: 0, mindmapHistory: 0, backgrounds: 0, createdAt: new Date().toISOString(), notes: 0, history: 0, resources: 0, trash: 0, bytes: 0, records: 0, external: 0, legacy: false, packageHash: 'a'.repeat(64), mapping: {}, result: null };
    const port: DocumentBackupPort = { begin: vi.fn().mockImplementation(async (id: string) => ({ ...summary, id })), record: vi.fn(), check: vi.fn(), finish: vi.fn(), confirm: vi.fn().mockImplementation(async (id: string) => ({ id, phase: 'restored', result: { committed: true, notes: 0 } })), inspect: vi.fn().mockResolvedValue([]), cancel: vi.fn(), release: vi.fn() };
    const backups = createDocumentBackup(port);
    const save = vi.spyOn(store.getState(), 'save');
    render(<App store={store} backups={backups} />);
    await menuCommand('本地备份与恢复…');
    await user.keyboard('{Control>}n{/Control}');
    expect(repository.records.size).toBe(0);
    await user.click(screen.getByRole('button', { name: '选择备份并预检' }));
    await screen.findByText(/完整性预检通过/);
    expect(port.confirm).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '确认恢复为副本' }));
    await waitFor(() => expect(backups.getState().phase).toBe('restored'));
    expect(port.confirm).toHaveBeenCalledWith(backups.getState().id);
    expect(save).not.toHaveBeenCalled();
    store.getState().dispose();
  });

  it('locks deletion to the displayed note and suppresses shortcuts until cancellation or confirmation', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const target = store.getState().active!.id;
    render(<App store={store} />);
    await user.type(within(screen.getByRole('tablist', { name: '已打开文档' })).getByRole('tab', { selected: true }), '{F2}');
    await user.clear(screen.getByRole('textbox', { name: '新文档名称' }));
    await user.type(screen.getByRole('textbox', { name: '新文档名称' }), '删除目标');
    await user.click(screen.getByRole('button', { name: '保存名称' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '重命名文档' })).not.toBeInTheDocument());
    const trigger = screen.getByRole('button', { name: '文件' });
    const requestDelete = async () => {
      await user.click(trigger);
      await user.click(screen.getByRole('menuitem', { name: '文档详情…' }));
      const details = screen.getByRole('dialog', { name: '文档详情' });
      await user.click(within(details).getByRole('button', { name: '移到回收站' }));
    };
    await requestDelete();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/删除目标/)).toBeVisible();
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(within(dialog).getByRole('button', { name: '移到回收站' })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus();
    await user.keyboard('{Control>}nks{/Control}');
    expect(store.getState().active?.id).toBe(target);
    expect(repository.records.size).toBe(1);
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(trigger).toHaveFocus();
    await requestDelete();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '移到回收站' }));
    await waitFor(() => expect(repository.records.get(target)?.deletedAt).not.toBeNull());
    expect(repository.records.get(target)?.title).toBe('删除目标');
    store.getState().dispose();
  });

  it('creates a real note, edits its title, searches it and switches theme by keyboard', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 10);
    await store.getState().initialize();
    render(<App store={store} />);

    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.keyboard('{Control>}n{/Control}');
    await user.type(await within(await screen.findByRole('tablist', { name: '已打开文档' })).findByRole('tab', { selected: true }), '{F2}');
    const title = screen.getByRole('textbox', { name: '新文档名称' });
    await user.clear(title);
    await user.type(title, '星港世界观');
    await user.click(screen.getByRole('button', { name: '保存名称' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '重命名文档' })).not.toBeInTheDocument());
    await waitFor(() => expect([...repository.records.values()][0]?.title).toBe('星港世界观'));
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    await user.click(body);
    await user.type(body, '角色艾琳');
    await waitFor(() => expect([...repository.records.values()][0]?.plainText).toBe('角色艾琳'));
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.getByRole('textbox', { name: '搜索笔记' })).toHaveFocus());
    await user.type(screen.getByRole('textbox', { name: '搜索笔记' }), '世界观');
    await screen.findByRole('button', { name: /星港世界观/ });
    const gear = screen.getByRole('button', { name: '工作台设置：主题与纸面' });
    await user.click(gear);
    const settings = screen.getByRole('dialog', { name: '工作台设置' });
    expect(within(settings).getByRole('heading', { name: '主题与纸面' })).toBeInTheDocument();
    expect(within(settings).getByRole('group', { name: '整页底板' })).toBeInTheDocument();
    await user.click(within(settings).getByRole('button', { name: '关闭设置' }));
    expect(gear).toHaveFocus();
    const pageAndReading = screen.getByRole('button', { name: '页面与阅读' });
    await user.click(pageAndReading);
    await user.click(screen.getByRole('button', { name: '整页底板 → 主题与纸面' }));
    await user.click(within(screen.getByRole('dialog', { name: '工作台设置' })).getByRole('button', { name: '关闭工作台设置' }));
    expect(pageAndReading).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '切换深色主题' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('mosaicmind-theme')).toBe('dark');
    expect(store.getState().draft?.content).toMatchObject({ format: 'markdown', source: '角色艾琳' });
    store.getState().dispose();
  });
});
