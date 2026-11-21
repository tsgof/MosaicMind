// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { UiRepository } from './App.fixtures';
import { markdownContent } from './domain/noteContent';
import { RepositoryError } from './domain/notes';
import { createWorkspaceStore } from './state/workspace';
import { MemoryDrafts } from './test/memoryDrafts';

async function setup() {
  const repository = new UiRepository();
  const a = await repository.create({ title: '草案', content: markdownContent('草案') });
  const b = await repository.create({ title: '资料', content: markdownContent('资料') });
  const store = createWorkspaceStore(repository, 60000, undefined, undefined, undefined, { port: new MemoryDrafts() });
  store.getState().enableDocumentTabs();
  await store.getState().openNote(a.id);
  return { store, repository, a, b };
}

describe('window document tab boundaries', () => {
  it('cannot leave or close an unresolved draft, then reuses the clean session and checkpoint', async () => {
    const { store, repository, a, b } = await setup();
    const session = store.getState().session!;
    store.getState().setEditorMode(session.sessionId, 'source');
    store.getState().edit({ title: a.title, content: markdownContent('未核实正文') });
    const saving = vi.spyOn(repository, 'save').mockRejectedValue(new RepositoryError('storage', '等待原回执'));
    try {
      await store.getState().openNote(b.id);
      expect(await store.getState().closeDocumentTab(a.id)).toBe(false);
      expect(store.getState().session).toBe(session);
      expect(store.getState().saveProblem).toBe('verify');
      expect(store.getState().documentTabs.map(tab => tab.note.id)).toEqual([a.id]);
      expect(new Set(saving.mock.calls.map(args => (args as unknown[])[3])).size).toBe(1);
      saving.mockRestore();
      await store.getState().openNote(b.id);
      await store.getState().openNote(a.id);
      expect(store.getState().session).toBe(session);
      expect(store.getState().editorMode).toBe('source');
      store.getState().edit({ title: a.title, content: markdownContent('切回后继续保存') });
      expect(await store.getState().save()).toBe(true);
      expect(repository.records.get(a.id)?.content).toEqual(markdownContent('切回后继续保存'));
      expect(store.getState().documentTabs.map(tab => tab.note.id)).toEqual([a.id, b.id]);
    } finally { store.getState().dispose(); }
  });

  it('never adopts an external revision into a parked session and closing does not delete', async () => {
    const { store, repository, a, b } = await setup();
    try {
      await store.getState().openNote(b.id);
      await repository.save(a.id, { title: a.title, content: markdownContent('另一窗口写入') }, a.revision);
      await store.getState().openNote(a.id);
      expect(store.getState().active?.id).toBe(b.id);
      expect(store.getState().error).toContain('别处变更');
      expect(await store.getState().closeDocumentTab(a.id)).toBe(true);
      expect(repository.records.get(a.id)?.deletedAt).toBeNull();
      await store.getState().openNote(a.id);
      expect(store.getState().draft?.content).toEqual(markdownContent('另一窗口写入'));
      expect(await store.getState().closeDocumentTab(a.id)).toBe(true);
      expect(store.getState().active?.id).toBe(b.id);
    } finally { store.getState().dispose(); }
  });

  it('leaves the project and tab unchanged during candidate composition', async () => {
    const { store, a, b } = await setup();
    try {
      await store.getState().setProjectId(null);
      store.getState().setComposition(true);
      await store.getState().setProjectId('other');
      await store.getState().openNote(b.id);
      expect(await store.getState().closeDocumentTab(a.id)).toBe(false);
      expect(store.getState().active?.id).toBe(a.id);
      expect(store.getState().projectId).toBeNull();
      store.getState().setComposition(false);
      await store.getState().setProjectId('other');
      expect(store.getState().active).toBeNull();
      expect(store.getState().documentTabs[0]?.note.id).toBe(a.id);
    } finally { store.getState().dispose(); }
  });
});
