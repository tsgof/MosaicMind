import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyDocument, RepositoryError, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { createWorkspaceStore } from './workspace';

class MemoryRepository implements NoteRepository {
  readonly records = new Map<string, Note>();
  failSave = false;
  private counter = 0;
  async list(query: string, view: NoteView): Promise<NoteSummary[]> {
    return [...this.records.values()].filter(note => (view === 'trash' ? !!note.deletedAt : !note.deletedAt)
      && `${note.title}\n${note.plainText}`.includes(query));
  }
  async get(id: string): Promise<Note> {
    const note = this.records.get(id);
    if (!note) throw new Error('Missing note');
    return structuredClone(note);
  }
  async create(draft: NoteDraft): Promise<Note> {
    const id = `test-${++this.counter}`;
    const now = new Date().toISOString();
    const note: Note = { ...draft, id, excerpt: draft.plainText.slice(0, 100), createdAt: now, updatedAt: now, deletedAt: null, revision: 1 };
    this.records.set(id, structuredClone(note));
    return this.get(id);
  }
  async save(id: string, draft: NoteDraft, expectedRevision: number): Promise<Note> {
    if (this.failSave) throw new RepositoryError('storage', '模拟磁盘失败');
    const previous = await this.get(id);
    if (previous.revision !== expectedRevision) throw new RepositoryError('conflict', '修订冲突');
    this.records.set(id, { ...previous, ...draft, excerpt: draft.plainText.slice(0, 100), revision: expectedRevision + 1 });
    return this.get(id);
  }
  async setDeleted(id: string, deleted: boolean, expectedRevision: number): Promise<Note> {
    const note = await this.get(id);
    if (note.revision !== expectedRevision) throw new Error('Conflict');
    this.records.set(id, { ...note, deletedAt: deleted ? new Date().toISOString() : null, revision: expectedRevision + 1 });
    return this.get(id);
  }
}

afterEach(() => vi.useRealTimers());

describe('workspace editing', () => {
  it('autosaves the latest draft and keeps navigation available after success', async () => {
    vi.useFakeTimers();
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository, 20);
    await store.getState().createNote();
    store.getState().edit({ title: '第一篇', document: emptyDocument(), plainText: '真实正文' });
    expect(store.getState().saveStatus).toBe('dirty');
    await vi.advanceTimersByTimeAsync(21);
    expect(store.getState().saveStatus).toBe('saved');
    const id = store.getState().active!.id;
    expect((await repository.get(id)).plainText).toBe('真实正文');
    await store.getState().setView('trash');
    expect(store.getState().active).toBeNull();
    store.getState().dispose();
  });

  it('keeps unsaved user content and blocks navigation when persistence fails', async () => {
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository);
    await store.getState().createNote();
    const originalId = store.getState().active!.id;
    const other = await repository.create({ title: '其他', document: emptyDocument(), plainText: '' });
    store.getState().edit({ title: '未保存', document: emptyDocument(), plainText: '不能丢失' });
    repository.failSave = true;
    await store.getState().openNote(other.id);
    expect(store.getState().active?.id).toBe(originalId);
    expect(store.getState().draft?.plainText).toBe('不能丢失');
    expect(store.getState().saveStatus).toBe('error');
    repository.failSave = false;
    await store.getState().saveAsNew();
    expect(store.getState().active?.id).not.toBe(originalId);
    expect(store.getState().saveStatus).toBe('saved');
    expect(store.getState().draft?.plainText).toBe('不能丢失');
    store.getState().dispose();
  });

  it('does not mark unsupported visible editor content as saved', async () => {
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository);
    await store.getState().createNote();
    store.getState().reportEditorError();
    store.getState().edit({ title: '标题仍可输入', document: emptyDocument(), plainText: '' });
    expect(await store.getState().save()).toBe(false);
    expect(store.getState().saveStatus).toBe('error');
    expect(store.getState().draft?.title).toBe('标题仍可输入');
    store.getState().acceptEditorUpdate({ title: '标题仍可输入', document: emptyDocument(), plainText: '已移除异常格式' });
    expect(await store.getState().save()).toBe(true);
    expect(store.getState().saveStatus).toBe('saved');
    store.getState().dispose();
  });

  it('persists edits made while an earlier save is still in flight', async () => {
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const firstSave = new Promise<void>(resolve => { entered = resolve; });
    class DelayedRepository extends MemoryRepository {
      private delayed = false;
      override async save(id: string, draft: NoteDraft, expectedRevision: number): Promise<Note> {
        if (!this.delayed) { this.delayed = true; entered(); await gate; }
        return super.save(id, draft, expectedRevision);
      }
    }
    const repository = new DelayedRepository();
    const store = createWorkspaceStore(repository, 1000);
    await store.getState().createNote();
    store.getState().edit({ title: '草稿 A', document: emptyDocument(), plainText: 'A' });
    const saving = store.getState().save();
    await firstSave;
    store.getState().edit({ title: '草稿 B', document: emptyDocument(), plainText: 'B' });
    const concurrentSave = store.getState().save();
    release();
    expect(await saving).toBe(true);
    expect(await concurrentSave).toBe(true);
    expect(store.getState().saveStatus).toBe('saved');
    expect((await repository.get(store.getState().active!.id)).plainText).toBe('B');
    expect((await repository.get(store.getState().active!.id)).revision).toBe(3);
    store.getState().dispose();
  });
});
