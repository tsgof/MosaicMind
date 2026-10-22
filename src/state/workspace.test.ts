import { richTextFixture } from '../test/fixtures/noteFidelity';
import { contentPlainText } from '../services/prepareNote';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RepositoryError, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { createWorkspaceStore } from './workspace';
import { markdownContent } from '../domain/noteContent';
import { MemoryOrganization } from '../test/memoryOrganization';
import type { NotePage } from '../domain/organization';

class MemoryRepository extends MemoryOrganization implements NoteRepository {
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
    const note: Note = { ...draft, plainText: contentPlainText(draft.content), id, excerpt: contentPlainText(draft.content).slice(0, 100), createdAt: now, updatedAt: now, deletedAt: null, revision: 1 };
    this.records.set(id, structuredClone(note));
    return this.get(id);
  }
  async save(id: string, draft: NoteDraft, expectedRevision: number): Promise<Note> {
    if (this.failSave) throw new RepositoryError('storage', '模拟磁盘失败');
    const previous = await this.get(id);
    if (previous.revision !== expectedRevision) throw new RepositoryError('conflict', '修订冲突');
    this.records.set(id, { ...previous, ...draft, plainText: contentPlainText(draft.content), excerpt: contentPlainText(draft.content).slice(0, 100), revision: expectedRevision + 1 });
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe('T6 organization, paging and asynchronous boundaries', () => {
  it.each(['dirty', 'saving', 'failure', 'conflict'])('organizes independently while the body is %s', async phase => {
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().setProjectId(null);
    await store.getState().createNote();
    await store.getState().createFolder('整理');
    const folderId = store.getState().folders[0]!.id, id = store.getState().active!.id;
    store.getState().edit({ title: 'draft', content: markdownContent('未保存 🧩\r\n') });
    const session = store.getState().session, draft = store.getState().draft;
    const original = repository.save.bind(repository), gate = deferred<void>(), entered = deferred<void>();
    const write = vi.spyOn(repository, 'save');
    let saving: Promise<boolean> | undefined;
    if (phase === 'saving') {
      write.mockImplementationOnce(async (...args) => { entered.resolve(); await gate.promise; return original(...args); });
      saving = store.getState().save(); await entered.promise;
    } else if (phase !== 'dirty') {
      write.mockRejectedValueOnce(new RepositoryError(phase === 'conflict' ? 'conflict' : 'storage', phase));
      expect(await store.getState().save()).toBe(false);
    }
    const request = write.mock.calls[0] ? JSON.stringify(write.mock.calls[0]) : null;
    const revision = store.getState().active!.revision, base = session!.baseRevision, local = session!.localVersion;
    await store.getState().organizeNote(id, { folderId, favorite: true });
    await store.getState().setFavoritesOnly(true);
    await store.getState().setFolder(folderId);
    await store.getState().setView('trash');
    expect(store.getState().active!.id).toBe(id);
    expect(store.getState().active!.revision).toBe(revision);
    expect(store.getState().session).toBe(session);
    expect(store.getState().draft).toBe(draft);
    expect(session!.baseRevision).toBe(base);
    expect(session!.localVersion).toBe(local);
    expect(await repository.getOrganization(id)).toEqual({ folderId, favorite: true });
    if (phase === 'saving') { gate.resolve(); expect(await saving).toBe(true); }
    if (phase === 'failure') {
      await store.getState().retry();
      expect(JSON.stringify(write.mock.calls[1])).toBe(request);
      expect(store.getState().saveStatus).toBe('saved');
    }
    if (phase === 'conflict') {
      await store.getState().retry();
      expect(write).toHaveBeenCalledOnce();
      expect(store.getState().error).toBe('conflict');
    }
    if (phase === 'dirty') expect(write).not.toHaveBeenCalled();
    store.getState().dispose();
  });

  it('loads stable pages and resets them after filter and metadata changes without navigating', async () => {
    const repository = new MemoryRepository();
    for (let index = 0; index < 65; index++) await repository.create({ title: 'note ' + index, content: markdownContent('已保存') });
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().setProjectId(null);
    expect(store.getState().notes).toHaveLength(30);
    const first = store.getState().notes[0]!.id;
    await store.getState().openNote(first);
    store.getState().edit({ title: '草稿', content: markdownContent('尚未保存') });
    await store.getState().loadMore(); await store.getState().loadMore();
    expect(store.getState().notes).toHaveLength(65);
    expect(new Set(store.getState().notes.map(note => note.id)).size).toBe(65);
    expect(store.getState().nextCursor).toBeNull();
    await store.getState().organizeNote(first, { favorite: true });
    expect(store.getState().notes).toHaveLength(30);
    await store.getState().setFavoritesOnly(true);
    expect(store.getState().notes.map(note => note.id)).toEqual([first]);
    await store.getState().setProjectId('other');
    expect(store.getState().notes).toHaveLength(0);
    expect(store.getState().active?.id).toBe(first);
    expect(store.getState().draft?.content).toEqual(markdownContent('尚未保存'));
    store.getState().dispose();
  });

  it.each(['success', 'failure'])('rejects a stale first-page %s after fast query/project switches', async mode => {
    vi.useFakeTimers();
    const repository = new MemoryRepository(), old = deferred<NotePage>();
    const store = createWorkspaceStore(repository);
    vi.spyOn(repository, 'listPage').mockReturnValueOnce(old.promise);
    const pending = store.getState().refresh();
    store.getState().setQuery('中文');
    await store.getState().setProjectId('project-new');
    if (mode === 'success') old.resolve({ items: [{ id: 'stale', title: '', excerpt: '', revision: 1, createdAt: '', updatedAt: '', deletedAt: null }], nextCursor: null });
    else old.reject(new Error('private body must never appear'));
    await pending;
    expect(store.getState()).toMatchObject({ projectId: 'project-new', notes: [], listError: null, loading: false });
    await vi.advanceTimersByTimeAsync(200);
    expect(repository.listPage).toHaveBeenCalledTimes(2); // old debounce cancelled
    store.getState().dispose();
  });

  it.each(['success', 'failure'])('rejects stale load-more %s, and retries current-page failure', async phase => {
    const repository = new MemoryRepository();
    for (let index = 0; index < 31; index++) await repository.create({ title: `${index}`, content: markdownContent() });
    const store = createWorkspaceStore(repository), old = deferred<NotePage>();
    await store.getState().refresh();
    vi.spyOn(repository, 'listPage').mockReturnValueOnce(old.promise);
    const more = store.getState().loadMore();
    await store.getState().setFavoritesOnly(true);
    if (phase === 'failure') old.reject(new Error('old'));
    else old.resolve({ items: [...repository.records.values()].slice(0, 1), nextCursor: { id: 'old', updatedAt: 'old' } });
    await more;
    expect(store.getState()).toMatchObject({ notes: [], listError: null, loadingMore: false });
    vi.mocked(repository.listPage).mockRejectedValueOnce(new Error('disk'));
    await store.getState().refresh();
    expect(store.getState().listError).toContain('查询失败');
    await store.getState().refresh();
    expect(store.getState().listError).toBeNull();
    store.getState().dispose();
  });

  it('retries the exact failed page cursor without duplicates or losing already loaded items', async () => {
    const repository = new MemoryRepository();
    for (let i = 0; i < 31; i++) await repository.create({ title: `${i}`, content: markdownContent() });
    const store = createWorkspaceStore(repository);
    await store.getState().refresh();
    const first = store.getState().notes, cursor = store.getState().nextCursor;
    const query = vi.spyOn(repository, 'listPage').mockRejectedValueOnce(new Error('page failure'));
    await store.getState().loadMore();
    expect(store.getState().notes).toBe(first);
    expect(store.getState().nextCursor).toBe(cursor);
    expect(store.getState().listError).toContain('加载更多失败');
    await store.getState().loadMore();
    expect(query.mock.calls[1]).toEqual(query.mock.calls[0]);
    expect(store.getState().notes).toHaveLength(31);
    expect(new Set(store.getState().notes.map(note => note.id)).size).toBe(31);
    expect(store.getState()).toMatchObject({ listError: null, nextCursor: null, loadingMore: false });
    store.getState().dispose();
  });

  it('keeps list and folder failures independent and never executes an old-context retry', async () => {
    const repository = new MemoryRepository(), store = createWorkspaceStore(repository);
    await store.getState().setProjectId(null); await store.getState().createNote();
    const id = store.getState().active!.id;
    const write = vi.spyOn(repository, 'organize').mockRejectedValueOnce(new RepositoryError('storage', '整理失败'));
    await store.getState().organizeNote(id, { favorite: true });
    expect(store.getState().organizationError).toBe('整理失败');
    await store.getState().refreshFolders();
    expect(store.getState().organizationError).toBe('整理失败');
    await store.getState().setProjectId('another');
    await store.getState().retryOrganization();
    expect(write).toHaveBeenCalledOnce();
    expect(store.getState().organizationError).toBeNull();
    store.getState().dispose();
  });

  it('discards old folder errors and old organization errors after project/filter changes', async () => {
    const repository = new MemoryRepository(), store = createWorkspaceStore(repository);
    const folders = deferred<Awaited<ReturnType<MemoryRepository['listFolders']>>>();
    vi.spyOn(repository, 'listFolders').mockReturnValueOnce(folders.promise);
    const old = store.getState().setProjectId(null);
    await store.getState().setProjectId('new-project');
    folders.reject(new Error('old folder error')); await old;
    expect(store.getState()).toMatchObject({ folders: [], foldersError: null, projectId: 'new-project' });
    await store.getState().createNote();
    const write = deferred<void>();
    vi.spyOn(repository, 'organize').mockReturnValueOnce(write.promise);
    const organizing = store.getState().organizeNote(store.getState().active!.id, { favorite: true });
    await store.getState().setFavoritesOnly(true);
    write.reject(new RepositoryError('storage', 'old organization error')); await organizing;
    expect(store.getState().organizationError).toBeNull();
    expect(store.getState().listError).toBeNull();
    store.getState().dispose();
  });

  it('waits for organization writes and allows explicit abandonment of a failed attempt', async () => {
    const repository = new MemoryRepository(), store = createWorkspaceStore(repository);
    await store.getState().createNote();
    const gate = deferred<void>();
    vi.spyOn(repository, 'organize').mockReturnValueOnce(gate.promise);
    const writing = store.getState().organizeNote(store.getState().active!.id, { favorite: true });
    let flushed = false;
    const closing = store.getState().flushOrganization().then(value => { flushed = true; return value; });
    await Promise.resolve(); expect(flushed).toBe(false);
    gate.reject(new RepositoryError('storage', '失败')); await writing;
    expect(await closing).toBe(false);
    store.getState().dismissOrganizationError();
    expect(await store.getState().flushOrganization()).toBe(true);
    expect(await repository.getOrganization(store.getState().active!.id)).toEqual({ folderId: null, favorite: false });
    store.getState().dispose();
  });

  it('does not query or rederive the list per keystroke and searches saved content only', async () => {
    const repository = new MemoryRepository(), store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const list = vi.spyOn(repository, 'listPage');
    for (let index = 0; index < 10; index++) store.getState().edit({ title: '', content: markdownContent('草稿' + index) });
    expect(list).not.toHaveBeenCalled();
    store.getState().setQuery('草稿'); await store.getState().refresh();
    expect(store.getState().notes).toEqual([]);
    expect(store.getState().draft?.content).toEqual(markdownContent('草稿9'));
    await store.getState().save(); await store.getState().refresh();
    expect(store.getState().notes).toHaveLength(1);
    store.getState().dispose();
  });

  it('localizes a broken record on open, retains the editor, and lets a normal record open', async () => {
    const repository = new MemoryRepository(), store = createWorkspaceStore(repository, 60000);
    const first = await repository.create({ title: 'good', content: markdownContent('ok') });
    const broken = await repository.create({ title: 'bad', content: markdownContent() });
    await store.getState().openNote(first.id);
    const session = store.getState().session;
    vi.spyOn(repository, 'get').mockRejectedValueOnce(new RepositoryError('storage', '损坏正文'));
    await store.getState().openNote(broken.id);
    expect(store.getState().active?.id).toBe(first.id);
    expect(store.getState().session).toBe(session);
    expect(store.getState().rowErrors[broken.id]).toContain(broken.id);
    await store.getState().openNote(broken.id);
    expect(store.getState().active?.id).toBe(broken.id);
    store.getState().dispose();
  });
});

describe('workspace editing', () => {
  it('acknowledges only the captured local version and never labels a newer draft saved', async () => {
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    const original = repository.save.bind(repository);
    let firstEntered!: () => void;
    let secondEntered!: () => void;
    let releaseFirst!: () => void;
    let releaseSecond!: () => void;
    const first = new Promise<void>(resolve => { firstEntered = resolve; });
    const second = new Promise<void>(resolve => { secondEntered = resolve; });
    vi.spyOn(repository, 'save')
      .mockImplementationOnce(async (...args) => { firstEntered(); await new Promise<void>(resolve => { releaseFirst = resolve; }); return original(...args); })
      .mockImplementationOnce(async (...args) => { secondEntered(); await new Promise<void>(resolve => { releaseSecond = resolve; }); return original(...args); });
    store.getState().edit({ title: 'A', content: markdownContent('正文 A  \n') });
    const saving = store.getState().save();
    await first;
    store.getState().edit({ title: 'B', content: markdownContent('新输入 B 🧩\n') });
    const statuses: string[] = [];
    const unsubscribe = store.subscribe(state => { statuses.push(state.saveStatus); });
    releaseFirst();
    await second;
    expect(store.getState().active?.content).toEqual(markdownContent('正文 A  \n'));
    expect(store.getState().draft?.content).toEqual(markdownContent('新输入 B 🧩\n'));
    expect(store.getState().session).toMatchObject({ localVersion: 2, committedVersion: 1, baseRevision: 2 });
    expect(store.getState().saveStatus).toBe('saving');
    expect(statuses).not.toContain('saved');
    releaseSecond();
    expect(await saving).toBe(true);
    expect(store.getState().saveStatus).toBe('saved');
    expect(store.getState().session).toMatchObject({ localVersion: 2, committedVersion: 2, baseRevision: 3 });
    unsubscribe();
    store.getState().dispose();
  });
  it('uses 600ms debounce and stops automatic/manual retries after a revision conflict', async () => {
    vi.useFakeTimers();
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository);
    await store.getState().createNote();
    const write = vi.spyOn(repository, 'save').mockRejectedValue(new RepositoryError('conflict', '修订冲突'));
    store.getState().edit({ title: 'first', content: markdownContent('草稿 A') });
    await vi.advanceTimersByTimeAsync(599);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledOnce();
    store.getState().acceptEditorUpdate({ title: 'newer', content: markdownContent('草稿 B') });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await store.getState().save()).toBe(false);
    expect(write).toHaveBeenCalledOnce();
    expect(store.getState().active?.revision).toBe(1);
    expect(store.getState().draft?.content).toEqual(markdownContent('草稿 B'));
    expect(store.getState().saveStatus).toBe('error');
    expect(store.getState().error).toBe('修订冲突');
    await store.getState().retry();
    expect(store.getState().error).toBe('修订冲突');
    await store.getState().createNote();
    expect(repository.records.size).toBe(1);
    store.getState().dispose();
  });
  it('autosaves the latest draft and keeps navigation available after success', async () => {
    vi.useFakeTimers();
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository, 20);
    await store.getState().createNote();
    store.getState().edit({ title: '第一篇', content: richTextFixture('真实正文') });
    expect(store.getState().saveStatus).toBe('dirty');
    await vi.advanceTimersByTimeAsync(21);
    expect(store.getState().saveStatus).toBe('saved');
    const id = store.getState().active!.id;
    expect((await repository.get(id)).plainText).toBe('真实正文');
    await store.getState().setView('trash');
    expect(store.getState().active?.id).toBe(id); // Filtering never navigates away from the editor.
    store.getState().dispose();
  });

  it('keeps unsaved user content and blocks navigation when persistence fails', async () => {
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository);
    await store.getState().createNote();
    const originalId = store.getState().active!.id;
    const other = await repository.create({ title: '其他', content: richTextFixture('') });
    store.getState().edit({ title: '未保存', content: richTextFixture('不能丢失') });
    repository.failSave = true;
    await store.getState().openNote(other.id);
    expect(store.getState().active?.id).toBe(originalId);
    expect((store.getState().draft ? contentPlainText(store.getState().draft!.content) : null)).toBe('不能丢失');
    expect(store.getState().saveStatus).toBe('error');
    repository.failSave = false;
    await store.getState().saveAsNew();
    expect(store.getState().active?.id).toBe(originalId);
    expect(store.getState().saveStatus).toBe('error');
    expect(store.getState().copyTask?.note?.content).toEqual(store.getState().draft?.content);
    expect((store.getState().draft ? contentPlainText(store.getState().draft!.content) : null)).toBe('不能丢失');
    store.getState().dispose();
  });

  it('does not mark unsupported visible editor content as saved', async () => {
    const repository = new MemoryRepository();
    const store = createWorkspaceStore(repository);
    await store.getState().createNote();
    store.getState().reportEditorError();
    store.getState().edit({ title: '标题仍可输入', content: richTextFixture('') });
    expect(await store.getState().save()).toBe(false);
    expect(store.getState().saveStatus).toBe('error');
    expect(store.getState().draft?.title).toBe('标题仍可输入');
    store.getState().acceptEditorUpdate({ title: '标题仍可输入', content: richTextFixture('已移除异常格式') });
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
    store.getState().edit({ title: '草稿 A', content: richTextFixture('A') });
    const saving = store.getState().save();
    await firstSave;
    store.getState().edit({ title: '草稿 B', content: richTextFixture('B') });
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
