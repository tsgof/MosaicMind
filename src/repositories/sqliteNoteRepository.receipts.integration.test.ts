import { LegacySqlJsClient,SqlJsClient,wasmPath } from './sqliteNoteRepository.fixtures';


import { richTextFixture } from '../test/fixtures/noteFidelity';

import { contentPlainText } from '../services/prepareNote';

import { afterEach,beforeEach,describe,expect,it } from 'vitest';

import initSqlJs,{ type Database as MemoryDatabase } from 'sql.js';


import migration from '../../src-tauri/migrations/0001_notes.sql?raw';

import operationsMigration from '../../src-tauri/migrations/0002_note_operations.sql?raw';

import restoreMigration from '../../src-tauri/migrations/0003_backup_restore.sql?raw';

import coreMigration from '../../src-tauri/migrations/0004_core_entities.sql?raw';

import libraryMigration from '../../src-tauri/migrations/0005_library.sql?raw';

import aiMigration from '../../src-tauri/migrations/0006_ai_pipeline.sql?raw';

import explorerMigration from '../../src-tauri/migrations/0007_multi_view_exploration.sql?raw';

import viewLayoutsMigration from '../../src-tauri/migrations/0008_view_layout_and_timeline.sql?raw';

import explorerHistoryMigration from '../../src-tauri/migrations/0009_explorer_history.sql?raw';

import organizationMigration from '../../src-tauri/migrations/0010_note_organization.sql?raw';

import importMigration from '../../src-tauri/migrations/0011_markdown_import.sql?raw';

import resourceMigration from '../../src-tauri/migrations/0012_document_resources.sql?raw';

import recoveryMigration from '../../src-tauri/migrations/0013_draft_recovery_copies.sql?raw';

import historyMigration from '../../src-tauri/migrations/0014_note_history.sql?raw';

import backupMigration from '../../src-tauri/migrations/0015_document_backups.sql?raw';

import workflowMigration from '../../src-tauri/migrations/0016_document_workflow.sql?raw';








import { type RepositoryError } from '../domain/notes';

import { SqliteNoteRepository } from './sqliteNoteRepository';

import { createWorkspaceStore } from '../state/workspace';


import { markdownContent } from '../domain/noteContent';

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
    db.run(organizationMigration);
    db.run(importMigration);
    db.run(resourceMigration);
    db.run(recoveryMigration);
    db.run(historyMigration);
    db.run(backupMigration);
    db.run(workflowMigration);
    repository = new SqliteNoteRepository(new SqlJsClient(db));
  });

  afterEach(() => db.close());






  it('returns its own revision when another writer updates before receipt retrieval', async () => {
    const created = await repository.create({ title: 'original', content: richTextFixture('') });
    let interleave = true;
    class InterleavedClient extends SqlJsClient {
      override async select<T>(sql: string, values?: unknown[]): Promise<T> {
        if (interleave && sql.includes('FROM note_operations')) {
          interleave = false;
          await repository.save(created.id, { title: 'external B', content: richTextFixture('B') }, 2);
        }
        return super.select<T>(sql, values);
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new InterleavedClient(db)), 60000);
    await store.getState().openNote(created.id);
    store.getState().edit({ title: 'local A', content: richTextFixture('A') });
    expect(await store.getState().save()).toBe(true);
    expect(store.getState().active).toMatchObject({ title: 'local A', revision: 2 });
    store.getState().edit({ title: 'local A continued', content: richTextFixture('A2') });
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
    const draft = { title: 'one creation', content: richTextFixture('content') };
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
    store.getState().edit({ title: 'A', content: richTextFixture('A') });
    loseRead = true;
    expect(await store.getState().save()).toBe(false);
    store.getState().edit({ title: 'B', content: richTextFixture('B') });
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
    const draft = { title: '星港档案', content: richTextFixture('角色 艾琳 的时间线') };
    const created = await repository.create(draft);
    expect(created.title).toBe(draft.title);
    expect(created.content).toEqual(draft.content);
    expect((await repository.list('艾琳', 'notes')).map(note => note.id)).toEqual([created.id]);
    expect(await repository.list('%', 'notes')).toEqual([]);
    expect(await repository.list("' OR 1=1 --", 'notes')).toEqual([]);
    expect((await repository.get(created.id)).plainText).toBe(contentPlainText(draft.content));
  });


  it('creates project-scoped notes and keeps unassigned notes in a separate scope', async () => {
    const { CoreRepository } = await import('./coreRepository');
    const core = new CoreRepository(new SqlJsClient(db));
    const workspace = await core.createWorkspace('Notes project scope');
    const project = await core.createProject({ workspaceId: workspace.id, name: 'Scoped' });
    const assigned = await repository.create({ projectId: project.id, title: '项目笔记', content: richTextFixture('A') });
    const unassigned = await repository.create({ projectId: null, title: '未归属笔记', content: richTextFixture('B') });
    expect((await repository.list('', 'notes', project.id)).map(note => note.id)).toEqual([assigned.id]);
    expect((await repository.list('', 'notes', null)).map(note => note.id)).toEqual([unassigned.id]);
    expect(await repository.get(assigned.id)).toMatchObject({ projectId: project.id });
    expect((await repository.save(assigned.id, { ...assigned, title: '项目笔记修订' }, 1)).projectId).toBe(project.id);
  });


  it('rejects stale writes without overwriting content and supports trash restore', async () => {
    const created = await repository.create({ title: '原文', content: richTextFixture('A') });
    const saved = await repository.save(created.id, { title: '修订', content: richTextFixture('B') }, created.revision);
    await expect(repository.save(created.id, { title: '旧窗口', content: richTextFixture('C') }, created.revision))
      .rejects.toMatchObject({ kind: 'conflict' } satisfies Partial<RepositoryError>);
    expect((await repository.get(created.id)).plainText).toBe('B');
    const removed = await repository.setDeleted(created.id, true, saved.revision);
    expect(await repository.list('', 'notes')).toEqual([]);
    expect((await repository.list('', 'trash')).map(note => note.id)).toEqual([created.id]);
    await repository.setDeleted(created.id, false, removed.revision);
    expect((await repository.list('', 'notes')).map(note => note.id)).toEqual([created.id]);
  });


  it.each(['inflight', 'before-commit', 'lost-response', 'conflict'])('keeps real SQL organization independent of a fixed body request: %s', async phase => {
    const sql = new SqlJsClient(db);
    const note = await repository.create({ title: '原始', content: markdownContent('原文\r\n') });
    const folderId = crypto.randomUUID();
    await repository.createFolder(null, '固定请求', folderId);
    const requests: unknown[][] = [];
    let entered!: () => void, release!: () => void;
    const waiting = new Promise<void>(resolve => { entered = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    let intercepted = false;
    const wrapped = new SqliteNoteRepository({ select: sql.select.bind(sql), execute: async (query, values) => {
      if (query.startsWith('INSERT INTO note_commit_envelopes')) {
        requests.push(structuredClone(values!));
        if (!intercepted) {
          intercepted = true;
          if (phase === 'before-commit') throw new Error('simulated write failure');
          if (phase === 'inflight') { entered(); await gate; }
          if (phase === 'lost-response') { await sql.execute(query, values); throw new Error('simulated response loss'); }
        }
      }
      return sql.execute(query, values);
    } });
    const store = createWorkspaceStore(wrapped, 60000);
    await store.getState().setProjectId(null); await store.getState().openNote(note.id);
    store.getState().edit({ title: '待保存', content: markdownContent('保留完整草稿 🧩  \r\n') });
    const session = store.getState().session;
    if (phase === 'conflict') await repository.save(note.id, { title: '外部', content: markdownContent('外部修订') }, 1);
    const saving = store.getState().save();
    if (phase === 'inflight') await waiting; else expect(await saving).toBe(false);
    const contentBefore = await sql.select('SELECT * FROM notes');
    await store.getState().organizeNote(note.id, { folderId, favorite: true });
    expect(await sql.select('SELECT * FROM notes')).toEqual(contentBefore);
    expect(store.getState().session).toBe(session);
    expect(store.getState().active!.revision).toBe(1);
    expect(session!.baseRevision).toBe(1);
    expect(await repository.getOrganization(note.id)).toEqual({ folderId, favorite: true });
    if (phase === 'inflight') { release(); expect(await saving).toBe(true); }
    else await store.getState().retry();
    if (phase === 'conflict') {
      expect(requests).toHaveLength(1);
      expect(store.getState().saveStatus).toBe('error');
      expect((await repository.get(note.id)).plainText).toBe('外部修订');
    } else {
      if (phase !== 'inflight') expect(requests[1]).toEqual(requests[0]);
      expect(store.getState().active!.revision).toBe(2);
      expect((await repository.get(note.id)).content).toEqual(markdownContent('保留完整草稿 🧩  \r\n'));
      expect((await sql.select('SELECT * FROM note_versions WHERE note_id=$1', [note.id]))).toHaveLength(2);
    }
    store.getState().dispose();
  });


  it('upgrades an old populated database without rewriting content, history or exact receipts', async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmPath });
    const old = new SQL.Database();
    try {
      for (const step of [migration, operationsMigration, restoreMigration, coreMigration, libraryMigration, aiMigration, explorerMigration, viewLayoutsMigration, explorerHistoryMigration]) old.run(step);
      const sql = new LegacySqlJsClient(old), repo = new SqliteNoteRepository(sql);
      const note = await repo.create({ title: '升级前', content: richTextFixture('旧正文') });
      const snapshot = await sql.select('SELECT * FROM notes');
      const history = await sql.select('SELECT * FROM note_versions');
      const receipts = await sql.select('SELECT * FROM note_operations');
      old.run(organizationMigration);
      expect(await repo.getOrganization(note.id)).toEqual({ folderId: null, favorite: false });
      expect(await sql.select('SELECT * FROM notes')).toEqual(snapshot);
      expect(await sql.select('SELECT * FROM note_versions')).toEqual(history);
      expect(await sql.select('SELECT * FROM note_operations')).toEqual(receipts);
      expect((await sql.select<{ name: string }[]>("SELECT name FROM sqlite_master WHERE type='index'")).map(row => row.name)).toEqual(expect.arrayContaining(['note_organization_folder', 'note_organization_favorite', 'notes_project_page', 'notes_page', 'folders_scope']));
      expect((await repo.listPage({ query: '', view: 'notes', projectId: null })).items[0]).toMatchObject({ format: 'tiptap', favorite: false, folderId: null });
    } finally { old.close(); }
  });
});
