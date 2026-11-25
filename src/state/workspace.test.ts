import { richTextFixture } from '../test/fixtures/noteFidelity';
import { contentPlainText } from '../services/prepareNote';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkspaceStore } from './workspace';
import { markdownContent } from '../domain/noteContent';
import { RepositoryError, type Note, type NoteDraft } from '../domain/notes';
import { MemoryRepository } from './workspace.fixtures';

afterEach(() => vi.useRealTimers());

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
