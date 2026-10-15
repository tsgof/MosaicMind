import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database as MemoryDatabase } from 'sql.js';
import { createRequire } from 'node:module';
import migration from '../../src-tauri/migrations/0001_notes.sql?raw';
import operationsMigration from '../../src-tauri/migrations/0002_note_operations.sql?raw';
import restoreMigration from '../../src-tauri/migrations/0003_backup_restore.sql?raw';
import coreMigration from '../../src-tauri/migrations/0004_core_entities.sql?raw';
import libraryMigration from '../../src-tauri/migrations/0005_library.sql?raw';
import aiMigration from '../../src-tauri/migrations/0006_ai_pipeline.sql?raw';
import explorerMigration from '../../src-tauri/migrations/0007_multi_view_exploration.sql?raw';
import viewLayoutsMigration from '../../src-tauri/migrations/0008_view_layout_and_timeline.sql?raw';
import explorerHistoryMigration from '../../src-tauri/migrations/0009_explorer_history.sql?raw';
import { BackupRepository } from './backupRepository';
import { decodeBackup } from '../domain/backup';
import { emptyDocument, type RepositoryError } from '../domain/notes';
import { SqliteNoteRepository, type SqlClient } from './sqliteNoteRepository';
import { createWorkspaceStore } from '../state/workspace';

const require = createRequire(import.meta.url);
const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');

class SqlJsClient implements SqlClient {
  constructor(private readonly db: MemoryDatabase) {}

  private params(values: unknown[]): (string | number | null)[] {
    return values.map(value => {
      if (value === null || typeof value === 'string' || typeof value === 'number') return value;
      throw new Error('Unsupported SQL test parameter');
    });
  }

  async select<T>(sql: string, values: unknown[] = []): Promise<T> {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(this.params(values));
      const rows: Record<string, unknown>[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows as T;
    } finally { statement.free(); }
  }

  async execute(sql: string, values: unknown[] = []): Promise<{ rowsAffected: number }> {
    const statement = this.db.prepare(sql);
    try { statement.bind(this.params(values)); statement.step(); }
    finally { statement.free(); }
    return { rowsAffected: this.db.getRowsModified() };
  }
}

describe('SQLite migration and note repository', () => {
  let db: MemoryDatabase;
  let repository: SqliteNoteRepository;

  beforeEach(async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmPath });
    db = new SQL.Database();
    db.run(migration);
    db.run(operationsMigration);
    db.run(restoreMigration);
    db.run(coreMigration);
    db.run(libraryMigration);
    db.run(aiMigration);
    db.run(explorerMigration);
    db.run(viewLayoutsMigration);
    db.run(explorerHistoryMigration);
    repository = new SqliteNoteRepository(new SqlJsClient(db));
  });
  afterEach(() => db.close());

  it('preserves edits made after an uncertain save-as-new when retry resolves the original copy', async () => {
    let lose = false;
    class Client extends SqlJsClient {
      override async execute(sql: string, values?: unknown[]) {
        const result = await super.execute(sql, values);
        if (lose) { lose = false; throw new Error('lost response'); }
        return result;
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new Client(db)), 60000);
    await store.getState().createNote();
    store.getState().edit({ title: 'copy A', document: emptyDocument(), plainText: 'A' });
    lose = true;
    await store.getState().saveAsNew();
    store.getState().edit({ title: 'copy B', document: emptyDocument(), plainText: 'B' });
    await store.getState().retry();
    expect(store.getState().draft?.title).toBe('copy B');
    expect(store.getState().saveStatus).toBe('dirty');
    expect(await store.getState().save()).toBe(true);
    expect(await repository.list('', 'notes')).toHaveLength(2);
    expect((await repository.get(store.getState().active!.id)).title).toBe('copy B');
    store.getState().dispose();
  });

  it('backs up live and deleted notes, restores independent copies and never overwrites current content', async () => {
    const note = await repository.create({ title: 'original', document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文', marks: [{ type: 'bold' }] }] }] }, plainText: '正文' });
    const trash = await repository.create({ title: 'trash', document: emptyDocument(), plainText: '' });
    await repository.setDeleted(trash.id, true, 1);
    const backups = new BackupRepository(new SqlJsClient(db));
    const file = await backups.export();
    const payload = await decodeBackup(file);
    expect(payload.notes).toHaveLength(2);
    expect(payload.notes.find(row => row.id === note.id)?.document).toEqual(note.document);
    expect(payload.notes.find(row => row.id === trash.id)?.deletedAt).not.toBeNull();
    expect(Object.keys(payload)).toEqual(['format', 'version', 'createdAt', 'notes']);
    await repository.save(note.id, { ...note, title: 'current edit' }, 1);
    const operationId = crypto.randomUUID();
    expect(await backups.restore(file, operationId)).toBe(2);
    expect(await backups.restore(file, operationId)).toBe(2);
    expect(await repository.list('', 'notes')).toHaveLength(2);
    expect(await repository.list('', 'trash')).toHaveLength(2);
    expect((await repository.get(note.id)).title).toBe('current edit');
    const restored = (await repository.list('', 'notes')).find(row => row.id !== note.id)!;
    expect(await repository.get(restored.id)).toMatchObject({ title: 'original', document: note.document, createdAt: note.createdAt });
    await expect(backups.restore(file.replace('original', 'tampered'), crypto.randomUUID())).rejects.toMatchObject({ kind: 'invalid' });
    expect(await repository.list('', 'notes')).toHaveLength(2);
  });

  it('rolls back a failed multi-note restoration and retries after a lost commit response', async () => {
    await repository.create({ title: 'one', document: emptyDocument(), plainText: '' });
    await repository.create({ title: 'two', document: emptyDocument(), plainText: '' });
    const backups = new BackupRepository(new SqlJsClient(db));
    const file = await backups.export();
    db.run("CREATE TRIGGER fail_restore BEFORE INSERT ON notes WHEN NEW.title='two' BEGIN SELECT RAISE(ABORT,'disk failure'); END;");
    const operationId = crypto.randomUUID();
    await expect(backups.restore(file, operationId)).rejects.toThrow('disk failure');
    expect(await repository.list('', 'notes')).toHaveLength(2);
    db.run('DROP TRIGGER fail_restore');
    let lost = true;
    class LostResponseClient extends SqlJsClient {
      override async execute(sql: string, values?: unknown[]) {
        const result = await super.execute(sql, values);
        if (lost) { lost = false; throw new Error('response lost'); }
        return result;
      }
    }
    await expect(new BackupRepository(new LostResponseClient(db)).restore(file, operationId)).rejects.toThrow('response lost');
    expect(await backups.restore(file, operationId)).toBe(2);
    expect(await repository.list('', 'notes')).toHaveLength(4);
  });

  it('honors a fixed delete ID even if active selection changes and retries deletion idempotently', async () => {
    let lose = false;
    class Client extends SqlJsClient {
      override async execute(sql: string, values?: unknown[]) {
        const result = await super.execute(sql, values);
        if (lose) { lose = false; throw new Error('lost response'); }
        return result;
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new Client(db)));
    await store.getState().createNote();
    const original = store.getState().active!;
    await store.getState().createNote();
    const other = store.getState().active!;
    lose = true;
    await store.getState().setDeleted(true, original);
    await store.getState().retry();
    expect((await repository.get(original.id)).deletedAt).not.toBeNull();
    expect(await repository.get(other.id)).toMatchObject({ deletedAt: null, revision: 1 });
    expect(store.getState().active?.id).toBe(other.id);
    store.getState().dispose();
  });

  it('returns its own revision when another writer updates before receipt retrieval', async () => {
    const created = await repository.create({ title: 'original', document: emptyDocument(), plainText: '' });
    let interleave = true;
    class InterleavedClient extends SqlJsClient {
      override async select<T>(sql: string, values?: unknown[]): Promise<T> {
        if (interleave && sql.includes('FROM note_operations')) {
          interleave = false;
          await repository.save(created.id, { title: 'external B', document: emptyDocument(), plainText: 'B' }, 2);
        }
        return super.select<T>(sql, values);
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new InterleavedClient(db)), 60000);
    await store.getState().openNote(created.id);
    store.getState().edit({ title: 'local A', document: emptyDocument(), plainText: 'A' });
    expect(await store.getState().save()).toBe(true);
    expect(store.getState().active).toMatchObject({ title: 'local A', revision: 2 });
    store.getState().edit({ title: 'local A continued', document: emptyDocument(), plainText: 'A2' });
    expect(await store.getState().save()).toBe(false);
    expect((await repository.get(created.id)).title).toBe('external B');
    store.getState().dispose();
  });

  it('retries create/save/delete after lost responses using durable receipts, including after reopening', async () => {
    let loseResponse = true;
    class LostResponseClient extends SqlJsClient {
      override async execute(sql: string, values?: unknown[]) {
        const result = await super.execute(sql, values);
        if (loseResponse) { loseResponse = false; throw new Error('response lost after commit'); }
        return result;
      }
    }
    const uncertain = new SqliteNoteRepository(new LostResponseClient(db));
    const draft = { title: 'one creation', document: emptyDocument(), plainText: 'content' };
    const createId = crypto.randomUUID();
    await expect(uncertain.create(draft, createId)).rejects.toThrow('response lost');
    const created = await repository.create(draft, createId);
    expect(await repository.list('', 'notes')).toHaveLength(1);
    const saveId = crypto.randomUUID();
    loseResponse = true;
    await expect(uncertain.save(created.id, { ...draft, title: 'saved' }, 1, saveId)).rejects.toThrow('response lost');
    await repository.save(created.id, { ...draft, title: 'external' }, 2);
    const retried = await new SqliteNoteRepository(new SqlJsClient(db)).save(created.id, { ...draft, title: 'saved' }, 1, saveId);
    expect(retried).toMatchObject({ title: 'saved', revision: 2 });
    expect((await repository.get(created.id)).title).toBe('external');
    const deleteId = crypto.randomUUID();
    loseResponse = true;
    await expect(uncertain.setDeleted(created.id, true, 3, deleteId)).rejects.toThrow('response lost');
    expect((await repository.setDeleted(created.id, true, 3, deleteId)).revision).toBe(4);
    expect(await repository.list('', 'trash')).toHaveLength(1);
    await expect(repository.create({ ...draft, title: 'different payload' }, createId)).rejects.toMatchObject({ kind: 'invalid' });
    expect((await repository.get(created.id)).revision).toBe(4);
  });

  it('retains an uncertain save snapshot, then saves newer edits exactly once', async () => {
    let loseRead = false;
    class LostReadClient extends SqlJsClient {
      override async select<T>(sql: string, values?: unknown[]): Promise<T> {
        if (loseRead && sql.includes('FROM note_operations')) { loseRead = false; throw new Error('receipt unavailable'); }
        return super.select<T>(sql, values);
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new LostReadClient(db)), 60000);
    await store.getState().createNote();
    const id = store.getState().active!.id;
    store.getState().edit({ title: 'A', document: emptyDocument(), plainText: 'A' });
    loseRead = true;
    expect(await store.getState().save()).toBe(false);
    store.getState().edit({ title: 'B', document: emptyDocument(), plainText: 'B' });
    expect(await store.getState().save()).toBe(true);
    expect(await repository.get(id)).toMatchObject({ title: 'B', revision: 3 });
    store.getState().dispose();
  });

  it('retries a failed create from the UI without duplicating a committed note', async () => {
    let loseResponse = true;
    class LostResponseClient extends SqlJsClient {
      override async execute(sql: string, values?: unknown[]) {
        const result = await super.execute(sql, values);
        if (loseResponse) { loseResponse = false; throw new Error('lost'); }
        return result;
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new LostResponseClient(db)));
    await store.getState().createNote();
    expect(store.getState().error).not.toBeNull();
    await store.getState().retry();
    expect(store.getState().active).not.toBeNull();
    expect(await repository.list('', 'notes')).toHaveLength(1);
    store.getState().dispose();
  });

  it('creates, reloads, searches Chinese text and treats SQL metacharacters literally', async () => {
    const draft = { title: '星港档案', document: emptyDocument(), plainText: '角色 艾琳 的时间线' };
    const created = await repository.create(draft);
    expect(created.title).toBe(draft.title);
    expect(created.document).toEqual(draft.document);
    expect((await repository.list('艾琳', 'notes')).map(note => note.id)).toEqual([created.id]);
    expect(await repository.list('%', 'notes')).toEqual([]);
    expect(await repository.list("' OR 1=1 --", 'notes')).toEqual([]);
    expect((await repository.get(created.id)).plainText).toBe(draft.plainText);
  });

  it('creates project-scoped notes and keeps unassigned notes in a separate scope', async () => {
    const { CoreRepository } = await import('./coreRepository');
    const core = new CoreRepository(new SqlJsClient(db));
    const workspace = await core.createWorkspace('Notes project scope');
    const project = await core.createProject({ workspaceId: workspace.id, name: 'Scoped' });
    const assigned = await repository.create({ projectId: project.id, title: '项目笔记', document: emptyDocument(), plainText: 'A' });
    const unassigned = await repository.create({ projectId: null, title: '未归属笔记', document: emptyDocument(), plainText: 'B' });
    expect((await repository.list('', 'notes', project.id)).map(note => note.id)).toEqual([assigned.id]);
    expect((await repository.list('', 'notes', null)).map(note => note.id)).toEqual([unassigned.id]);
    expect(await repository.get(assigned.id)).toMatchObject({ projectId: project.id });
    expect((await repository.save(assigned.id, { ...assigned, title: '项目笔记修订' }, 1)).projectId).toBe(project.id);
  });

  it('rejects stale writes without overwriting content and supports trash restore', async () => {
    const created = await repository.create({ title: '原文', document: emptyDocument(), plainText: 'A' });
    const saved = await repository.save(created.id, { title: '修订', document: emptyDocument(), plainText: 'B' }, created.revision);
    await expect(repository.save(created.id, { title: '旧窗口', document: emptyDocument(), plainText: 'C' }, created.revision))
      .rejects.toMatchObject({ kind: 'conflict' } satisfies Partial<RepositoryError>);
    expect((await repository.get(created.id)).plainText).toBe('B');
    const removed = await repository.setDeleted(created.id, true, saved.revision);
    expect(await repository.list('', 'notes')).toEqual([]);
    expect((await repository.list('', 'trash')).map(note => note.id)).toEqual([created.id]);
    await repository.setDeleted(created.id, false, removed.revision);
    expect((await repository.list('', 'notes')).map(note => note.id)).toEqual([created.id]);
  });

  it('rejects invalid document data before storing and refuses unsupported stored documents', async () => {
    const note = await repository.create({ title: '安全', document: emptyDocument(), plainText: '' });
    await expect(repository.save(note.id, { title: '坏数据', document: { type: 'doc', content: [{ type: 'script' }] }, plainText: '' }, note.revision))
      .rejects.toMatchObject({ kind: 'invalid' });
    expect((await repository.get(note.id)).title).toBe('安全');
    db.run('UPDATE notes SET content_json = ? WHERE id = ?', ['{"type":"unknown"}', note.id]);
    await expect(repository.get(note.id)).rejects.toMatchObject({ kind: 'storage' });
  });
});
