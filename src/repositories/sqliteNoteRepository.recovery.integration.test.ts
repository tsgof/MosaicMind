import { SqlJsClient,wasmPath } from './sqliteNoteRepository.fixtures';




import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';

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

import { MemoryDrafts } from '../test/memoryDrafts';

import type { DraftRecord } from '../domain/draftRecovery';


import type { PreparedResource,ResourceRequest } from '../domain/documentResources';





import { SqliteNoteRepository } from './sqliteNoteRepository';

import { createWorkspaceStore } from '../state/workspace';


import { markdownContent } from '../domain/noteContent';

import { LibraryRepository } from './libraryRepository';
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


  const resourceRequest = (noteId: string, hash = 'a'.repeat(64)): ResourceRequest => {
    const id = crypto.randomUUID();
    const file: PreparedResource = { storageId: id, source: `mosaicmind-asset://${id}`, name: '中文 🧩 [a].png', sha256: hash, kind: 'image', mime: 'image/png', size: 123, dimensions: { width: 1, height: 1 } };
    return { id, noteId, projectId: null, file };
  };

  const recoveryStore = (port: MemoryDrafts) => createWorkspaceStore(repository, 60000, undefined, undefined, undefined, { port, resources: async () => [], verifyResource: async () => undefined });

  const startRecoveryDraft = async (port: MemoryDrafts, source = '\ufeff# 新草稿 🧩 e\u0301  \r\n末尾\r\n') => {
    const store = recoveryStore(port); await store.getState().createNote();
    store.getState().edit({ title: 'T10 draft', content: { ...markdownContent(source), textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } } });
    return store;
  };

  it('T10 durable intent before Repository submission can be explicitly retried only with the original request', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port), save = vi.spyOn(repository, 'save');
    port.afterPublish = true; expect(await store.getState().save()).toBe(false); expect(save).not.toHaveBeenCalled();
    const record = structuredClone([...port.records.values()][0]!); store.getState().dispose(); port.afterPublish = false;
    const reopened = recoveryStore(port); await reopened.getState().initialize();
    const recovery = reopened.getState().draftRecovery!.store;
    expect(recovery.getState().entries[0]!.state).toBe('retry');
    await recovery.getState().retry(record.sessionId); await recovery.getState().retry(record.sessionId);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]).toEqual([record.noteId, record.pending!.draft, record.pending!.revision, record.pending!.operationId]);
    expect((await repository.get(record.noteId)).revision).toBe(2); reopened.getState().dispose();
  });

  it('T10 a failed confirmation checkpoint retains the original durable intent while known SQL success stays saved', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port), nativeWrite = port.write.bind(port);
    vi.spyOn(port, 'write').mockImplementation(async record => {
      if (!record.pending && record.committedVersion > 0) throw new Error('Confirmation publication failed');
      await nativeWrite(record);
    });
    const save = vi.spyOn(repository, 'save');
    expect(await store.getState().save()).toBe(true);
    expect(store.getState().saveStatus).toBe('saved');
    expect(store.getState().draftRecovery!.store.getState().checkpoint).toBe('error');
    const record = structuredClone([...port.records.values()][0]!);
    expect(record.pending).not.toBeNull(); expect((await repository.get(record.noteId)).revision).toBe(2);
    store.getState().dispose(); vi.mocked(port.write).mockImplementation(nativeWrite);
    const reopened = recoveryStore(port); await reopened.getState().initialize();
    expect(reopened.getState().draftRecovery!.store.getState().entries[0]!.state).toBe('committed');
    await reopened.getState().draftRecovery!.store.getState().retry(record.sessionId);
    expect(save).toHaveBeenCalledTimes(1);
    expect((await new SqlJsClient(db).select<unknown[]>('SELECT * FROM note_versions WHERE note_id=$1', [record.noteId])).length).toBe(2);
    reopened.getState().dispose();
  });

  it('T10 cleanup failure leaves a confirmed checkpoint that repeated startup can clear without another body write', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port); port.failDiscard = true;
    expect(await store.getState().save()).toBe(true);
    const record = structuredClone([...port.records.values()][0]!);
    expect(record.pending).toBeNull(); expect(store.getState().draftRecovery!.store.getState().diagnostics.join('')).toContain('清理未完成');
    store.getState().dispose(); const reopened = recoveryStore(port); await reopened.getState().initialize();
    const recovery = reopened.getState().draftRecovery!.store;
    expect(recovery.getState().entries[0]!.state).toBe('committed');
    port.failDiscard = false; await recovery.getState().clear(record.sessionId); await recovery.getState().scan();
    expect(recovery.getState().entries).toHaveLength(0); expect((await repository.get(record.noteId)).revision).toBe(2);
    reopened.getState().dispose();
  });

  it('T10 unreadable receipt/database facts preserve uncertainty and prohibit retry, restoration and cleanup', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port); port.afterPublish = true; await store.getState().save();
    const record = structuredClone([...port.records.values()][0]!); store.getState().dispose(); port.afterPublish = false;
    db.run('ALTER TABLE note_operations RENAME TO t10_held_operations');
    const reopened = recoveryStore(port); await reopened.getState().initialize();
    const recovery = reopened.getState().draftRecovery!.store;
    expect(recovery.getState().entries[0]!.state).toBe('unknown');
    await recovery.getState().retry(record.sessionId); await recovery.getState().clear(record.sessionId); await reopened.getState().restoreDraft(record.sessionId, true);
    expect(reopened.getState().active).toBeNull(); expect(port.records.get(record.sessionId)).toEqual(record);
    db.run('ALTER TABLE t10_held_operations RENAME TO note_operations'); await recovery.getState().scan();
    expect(recovery.getState().entries[0]!.state).toBe('retry');
    db.run('ALTER TABLE notes RENAME TO t10_held_notes'); await recovery.getState().scan();
    expect(recovery.getState().entries[0]!.state).toBe('unknown');
    db.run('ALTER TABLE t10_held_notes RENAME TO notes'); reopened.getState().dispose();
  });

  it('T10 conflict and deletion permit a single empty safe copy with an unsaved recovered body; repeated recovery is idempotent', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port); await store.getState().checkpointDraft();
    const record = structuredClone([...port.records.values()][0]!); store.getState().dispose();
    await repository.save(record.noteId, { title: 'external', content: markdownContent('较新数据库内容') }, 1);
    const reopened = recoveryStore(port); await reopened.getState().initialize();
    const recovery = reopened.getState().draftRecovery!.store;
    expect(recovery.getState().entries[0]!.state).toBe('conflict'); await reopened.getState().restoreDraft(record.sessionId, false); expect(reopened.getState().active).toBeNull();
    await repository.setDeleted(record.noteId, true, 2); await recovery.getState().scan(); expect(recovery.getState().entries[0]!.state).toBe('missing');
    await reopened.getState().restoreDraft(record.sessionId, true);
    expect(reopened.getState().active?.id).toBe(record.sessionId); expect(reopened.getState().draft?.content).toEqual(record.draft.content);
    expect((await repository.get(record.sessionId)).content).toEqual(markdownContent()); expect((await repository.get(record.noteId)).deletedAt).not.toBeNull();
    await reopened.getState().restoreDraft(record.sessionId, true); reopened.getState().dispose();
    const again = recoveryStore(port); await again.getState().initialize();
    expect(again.getState().draftRecovery!.store.getState().entries.some(e => e.record.sessionId === record.sessionId)).toBe(false);
    const sql = new SqlJsClient(db); expect((await sql.select<unknown[]>('SELECT * FROM notes')).length).toBe(2);
    again.getState().dispose();
  });

  it('T10 safe copy resources require actual source authorization and copy provenance; failed association atomically rolls back', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port); await store.getState().checkpointDraft();
    const record = structuredClone([...port.records.values()][0]!); store.getState().dispose();
    const resource = resourceRequest(record.noteId), sql = new SqlJsClient(db); await new LibraryRepository(sql).commitResource(resource);
    await expect(repository.createRecoveryCopy(record, [crypto.randomUUID()])).rejects.toThrow(); expect(await repository.find(record.sessionId)).toBeNull();
    const copy = await repository.createRecoveryCopy(record, [resource.id]); expect(copy.id).toBe(record.sessionId); expect(copy.content).toEqual(markdownContent());
    await repository.createRecoveryCopy(record, [resource.id]);
    const attached = await sql.select<{ asset_id: string; note_id: string }[]>('SELECT asset_id,note_id FROM asset_attachments ORDER BY note_id');
    expect(attached.length).toBe(2); expect(attached.every(a => a.asset_id === resource.id)).toBe(true);
    const other = await repository.create({ title: 'other', content: markdownContent() });
    const unauthorized: DraftRecord = { ...record, sessionId: crypto.randomUUID(), noteId: other.id, createdAt: other.createdAt };
    await expect(repository.createRecoveryCopy(unauthorized, [resource.id])).rejects.toThrow(); expect(await repository.find(unauthorized.sessionId)).toBeNull();
  });

  it('T12 portable authorization permits T10 safe copies and rejects a forged origin or missing restore receipt atomically', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port); await store.getState().checkpointDraft();
    const record = structuredClone([...port.records.values()][0]!); store.getState().dispose();
    const sql = new SqlJsClient(db), resource = resourceRequest(record.noteId), restoreId = crypto.randomUUID();
    await new LibraryRepository(sql).commitResource(resource);
    // Explicit imported fixture: no executable source operation is present in this target.
    db.run('DELETE FROM document_resource_operations');
    db.run('INSERT INTO document_backup_restores(operation_id,request_hash,package_hash,result_json) VALUES(?,?,?,?)', [restoreId, 'b'.repeat(64), 'c'.repeat(64), '{}']);
    db.run('INSERT INTO document_backup_resources(id,note_id,asset_id,name,sha256,size,mime,kind,restore_operation_id) VALUES(?,?,?,?,?,?,?,?,?)', [resource.id, record.noteId, resource.id, resource.file.name, resource.file.sha256, resource.file.size, resource.file.mime, resource.file.kind, restoreId]);
    const before = await sql.select('SELECT * FROM notes ORDER BY id');
    const forged = { ...record, sessionId: crypto.randomUUID(), createdAt: '2000-01-01T00:00:00.000Z' };
    await expect(repository.createRecoveryCopy(forged, [resource.id])).rejects.toThrow();
    expect(await sql.select('SELECT * FROM notes ORDER BY id')).toEqual(before);
    const copy = await repository.createRecoveryCopy(record, [resource.id]);
    expect(copy.id).toBe(record.sessionId); expect((await sql.select<unknown[]>('SELECT * FROM asset_attachments WHERE note_id=$1', [copy.id]))).toHaveLength(1);
    await repository.createRecoveryCopy(record, [resource.id]);
    const other = await repository.create({ title: 'unrelated', content: markdownContent() });
    await expect(repository.createRecoveryCopy({ ...record, sessionId: crypto.randomUUID(), noteId: other.id, createdAt: other.createdAt }, [resource.id])).rejects.toThrow();
    db.run('PRAGMA foreign_keys=OFF; DELETE FROM document_backup_restores; PRAGMA foreign_keys=ON');
    await expect(repository.createRecoveryCopy({ ...record, sessionId: crypto.randomUUID() }, [resource.id])).rejects.toThrow();
  });

  it('T12 migration preserves every populated v14 business column, exact history/receipts, settings and resource mappings', async () => {
    const note = await repository.create({ title: 'v14', content: markdownContent('\ufeff原文 e\u0301 🧩  \r\n') });
    const sql = new SqlJsClient(db); await new LibraryRepository(sql).commitResource(resourceRequest(note.id));
    await repository.createFolder(null, '旧文件夹'); await repository.organize(note.id, { favorite: true });
    db.run('INSERT INTO app_settings(key,value_json) VALUES(?,?)', ['t12.upgrade.fixture', '{"preserve":true}']);
    db.run('DROP TRIGGER note_operation_recovery_copy; DROP TABLE document_backup_provenance; DROP TABLE document_backup_resources; DROP TABLE document_backup_restores;');
    db.run(recoveryMigration);
    const tables = (await sql.select<{name:string}[]>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map(t => t.name);
    const before = await Promise.all(tables.map(t => sql.select(`SELECT * FROM ${t} ORDER BY 1`)));
    const SQL = await initSqlJs({ locateFile: () => wasmPath }), upgraded = new SQL.Database(db.export());
    try {
      upgraded.run(backupMigration); const next = new SqlJsClient(upgraded);
      expect(await Promise.all(tables.map(t => next.select(`SELECT * FROM ${t} ORDER BY 1`)))).toEqual(before);
      expect(await next.select('SELECT * FROM document_backup_restores')).toEqual([]);
      expect((await next.select<{integrity_check:string}[]>('PRAGMA integrity_check'))[0]!.integrity_check).toBe('ok');
    } finally { upgraded.close(); }
  });
});
