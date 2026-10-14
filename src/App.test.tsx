// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { encodeBackup } from './domain/backup';
import { App } from './App';
import { type Note, type NoteDraft, type NoteSummary, type NoteView } from './domain/notes';
import type { NoteRepository } from './repositories/noteRepository';
import { createWorkspaceStore } from './state/workspace';

class UiRepository implements NoteRepository {
  readonly records = new Map<string, Note>();
  async list(query: string, view: NoteView): Promise<NoteSummary[]> {
    return [...this.records.values()].filter(note => (view === 'notes' ? !note.deletedAt : !!note.deletedAt)
      && `${note.title} ${note.plainText}`.includes(query));
  }
  async get(id: string): Promise<Note> { return structuredClone(this.records.get(id)!); }
  async create(draft: NoteDraft): Promise<Note> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const note = { ...draft, id, excerpt: draft.plainText, createdAt: now, updatedAt: now, deletedAt: null, revision: 1 };
    this.records.set(id, note);
    return this.get(id);
  }
  async save(id: string, draft: NoteDraft, expectedRevision: number): Promise<Note> {
    const note = await this.get(id);
    if (note.revision !== expectedRevision) throw new Error('Revision conflict');
    this.records.set(id, { ...note, ...draft, excerpt: draft.plainText, revision: expectedRevision + 1 });
    return this.get(id);
  }
  async setDeleted(id: string, deleted: boolean, expectedRevision: number): Promise<Note> {
    const note = await this.get(id);
    if (note.revision !== expectedRevision) throw new Error('Revision conflict');
    this.records.set(id, { ...note, deletedAt: deleted ? new Date().toISOString() : null, revision: expectedRevision + 1 });
    return this.get(id);
  }
}

beforeAll(() => {
  // jsdom lacks native dialog methods; native focus trapping is verified in WebView2.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => document.querySelector('.prose-editor') });
  Object.defineProperty(window, 'scrollBy', { configurable: true, value: () => undefined });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: (index: number) => index === 0 ? rect : null }) });
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe('desktop workspace UI', () => {
  it('switches workbench views and manages the desktop panels and offline state', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository);
    render(<App store={store} />);

    await user.click(screen.getByRole('tab', { name: '知识图谱' }));
    expect(screen.getByRole('heading', { name: '知识图谱等待关系' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '折叠导航' }));
    expect(screen.getByRole('button', { name: '展开导航' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '隐藏检视器' }));
    expect(screen.queryByLabelText('当前内容检视器')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '显示检视器' }));
    expect(screen.getByLabelText('当前内容检视器')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '已同步' }));
    expect(screen.getByText('离线 · 更改保存在本机')).toBeVisible();
    store.getState().dispose();
  });

  it('validates a backup before confirmation, suppresses shortcuts and restores only after consent', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository);
    const backups = { export: vi.fn().mockResolvedValue('local-backup.json'), restore: vi.fn().mockResolvedValue(0) };
    render(<App store={store} backups={backups} />);
    await user.click(screen.getByRole('button', { name: '本地备份与恢复' }));
    await user.keyboard('{Control>}n{/Control}');
    expect(repository.records.size).toBe(0);
    const content = await encodeBackup([]);
    const file = new File([content], 'notes.json', { type: 'application/json' });
    // File.text is unavailable in this jsdom version; supply the actual selected file contents.
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
    await user.upload(screen.getByLabelText('选择备份文件'), file);
    await screen.findByText(/文件完整性校验通过/);
    expect(backups.restore).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '确认恢复为副本' }));
    await screen.findByText(/恢复完成/);
    expect(backups.restore).toHaveBeenCalledWith(content, expect.any(String));
    store.getState().dispose();
  });
  it('locks deletion to the displayed note and suppresses shortcuts until cancellation or confirmation', async () => {
    const user = userEvent.setup();
    const repository = new UiRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const target = store.getState().active!.id;
    render(<App store={store} />);
    await user.type(screen.getByRole('textbox', { name: '笔记标题' }), '删除目标');
    const trigger = screen.getByRole('button', { name: '移到回收站' });
    await user.click(trigger);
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
    await user.click(trigger);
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

    await user.keyboard('{Control>}n{/Control}');
    const title = await screen.findByRole('textbox', { name: '笔记标题' });
    await user.type(title, '星港世界观');
    await waitFor(() => expect([...repository.records.values()][0]?.title).toBe('星港世界观'));
    const body = screen.getByRole('textbox', { name: '笔记正文' });
    await user.click(body);
    await user.type(body, '角色艾琳');
    await waitFor(() => expect([...repository.records.values()][0]?.plainText).toBe('角色艾琳'));
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('textbox', { name: '搜索笔记' })).toHaveFocus();
    await user.type(screen.getByRole('textbox', { name: '搜索笔记' }), '世界观');
    await screen.findByRole('button', { name: /星港世界观/ });
    await user.click(screen.getByRole('button', { name: '切换浅色主题' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(store.getState().draft?.document.content[0]?.content?.[0]?.text).toBe('角色艾琳');
    store.getState().dispose();
  });
});
