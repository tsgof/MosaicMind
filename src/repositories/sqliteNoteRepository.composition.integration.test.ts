import { expect, it, vi } from 'vitest';
import initSqlJs from 'sql.js';
import { SqlJsClient, wasmPath } from './sqliteNoteRepository.fixtures';
import { SqliteNoteRepository } from './sqliteNoteRepository';
import { createWorkspaceStore } from '../state/workspace';
import { markdownContent } from '../domain/noteContent';

const migrations = import.meta.glob('../../src-tauri/migrations/*.sql', { query: '?raw', import: 'default', eager: true });

it.each([false, true])('reconciles confirmed composition receipts while preserving real validation errors (invalid: %s)', async invalid => {
  const SQL = await initSqlJs({ locateFile: () => wasmPath }), db = new SQL.Database();
  for (const name of Object.keys(migrations).sort()) db.run(migrations[name] as string);
  const repository = new SqliteNoteRepository(new SqlJsClient(db));
  const store = createWorkspaceStore(repository, 60000);
  try {
    const original = await repository.create({ title: 'synthetic composition', content: markdownContent('original') });
    await store.getState().openNote(original.id);
    store.getState().edit({ title: original.title, content: markdownContent('confirmed before composition') });
    const save = repository.save.bind(repository);
    let release!: () => void, entered!: () => void;
    const returned = new Promise<void>(resolve => { entered = resolve; });
    const paused = new Promise<void>(resolve => { release = resolve; });
    const saving = vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => {
      const receipt = await save(...args);
      entered(); await paused;
      return receipt;
    });
    const pending = store.getState().save();
    await returned;
    store.getState().setComposition(true);
    if (invalid) store.getState().reportEditorError();
    release(); expect(await pending).toBe(true);
    store.getState().setComposition(false);
    expect(store.getState().saveStatus).toBe(invalid ? 'error' : 'saved');
    if (invalid) expect(store.getState().error).toContain('正文包含暂不支持的格式');
    else expect(store.getState().error).toBeNull();
    expect(await store.getState().save()).toBe(!invalid);
    expect(saving).toHaveBeenCalledOnce();
    expect(store.getState().session).toMatchObject({ baseRevision: 2, localVersion: 1, committedVersion: 1 });
    expect((await repository.get(original.id)).content).toMatchObject({ source: 'confirmed before composition' });
  } finally { store.getState().dispose(); db.close(); }
});
