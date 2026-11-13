import { SqlJsClient,wasmPath } from './sqliteNoteRepository.fixtures';


import { richTextFixture } from '../test/fixtures/noteFidelity';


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

import { MemoryDrafts } from '../test/memoryDrafts';


import { createResourceTasks,type ResourceFiles } from '../services/documentResources';

import type { PreparedResource,ResourceRequest } from '../domain/documentResources';





import { SqliteNoteRepository,type SqlClient } from './sqliteNoteRepository';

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

  it('T10 upgrades a serialized real SQLite v12 snapshot preserving every business table including assets, receipts and settings', async () => {
    const note = await repository.create({ title: 'old', content: markdownContent('\ufeff中文\r\n') });
    const sql = new SqlJsClient(db); await new LibraryRepository(sql).commitResource(resourceRequest(note.id));
    await repository.createFolder(null, '旧文件夹'); await repository.organize(note.id, { favorite: true });
    await sql.execute('INSERT INTO app_settings(key,value_json) VALUES($1,$2)', ['t10.old', '{"keep":true}']);
    db.run('DROP TRIGGER note_operation_recovery_copy');
    const tables = (await sql.select<{name:string}[]>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map(t => t.name);
    const before = await Promise.all(tables.map(t => sql.select(`SELECT * FROM ${t} ORDER BY 1`)));
    const SQL = await initSqlJs({ locateFile: () => wasmPath }), upgraded = new SQL.Database(db.export());
    try { upgraded.run(recoveryMigration); const next = new SqlJsClient(upgraded); expect(await Promise.all(tables.map(t => next.select(`SELECT * FROM ${t} ORDER BY 1`)))).toEqual(before); expect((await next.select<{integrity_check:string}[]>('PRAGMA integrity_check'))[0]!.integrity_check).toBe('ok'); } finally { upgraded.close(); }
  });

  it('T10 recovery-copy title truncation keeps a Unicode character intact at the UTF-16 boundary', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port);
    store.getState().edit({ ...store.getState().draft!, title: '甲'.repeat(189) + '🧩末尾' });
    await store.getState().checkpointDraft(); const record = [...port.records.values()][0]!;
    const copy = await repository.createRecoveryCopy(record, []);
    expect(copy.title).toBe('甲'.repeat(189) + '（恢复副本）');
    expect(() => encodeURIComponent(copy.title)).not.toThrow();
    expect((await repository.get(record.noteId)).content).toEqual(markdownContent()); store.getState().dispose();
  });

  it('T8 upgrades a serialized v11 database preserving complete old content, assets, associations, versions, receipts and settings', async () => {
    const sql = new SqlJsClient(db), legacy = await repository.create({ title: 'legacy', content: richTextFixture('bold') });
    const note = await repository.create({ title: 'Markdown', content: markdownContent('中文 🧩\r\n![old](./neighbor.png)  ') });
    const library = new LibraryRepository(sql);
    const asset = await library.create({ originalFileName: '旧.txt', source: 'mosaicmind-asset://' + crypto.randomUUID(), sha256: 'b'.repeat(64), mimeType: 'text/plain', kind: 'text', sizeBytes: 4, projectId: null, domain: null }); await library.attach(asset.id, legacy.id);
    await repository.createFolder(null, '旧文件夹'); await repository.organize(note.id, { favorite: true });
    await sql.execute('INSERT INTO app_settings(key,value_json) VALUES($1,$2)', ['markdown.editor.appearance.v1', '{"font":"serif"}']);
    // Remove ONLY the new empty schema, serialize a real v11 fixture, then upgrade it.
    db.run('DROP TRIGGER document_resource_commit; DROP TRIGGER document_resource_validate; DROP TABLE document_resource_operations;');
    const tables = ['notes', 'asset_records', 'asset_attachments', 'inbox_items', 'note_versions', 'note_operations', 'folders', 'note_organization', 'app_settings'];
    const before = await Promise.all(tables.map(table => sql.select(`SELECT * FROM ${table} ORDER BY 1`)));
    const SQL = await initSqlJs({ locateFile: () => wasmPath }); const upgraded = new SQL.Database(db.export());
    try { upgraded.run(resourceMigration); const newSql = new SqlJsClient(upgraded); expect(await Promise.all(tables.map(table => newSql.select(`SELECT * FROM ${table} ORDER BY 1`)))).toEqual(before); expect((await new LibraryRepository(newSql).commitResource(resourceRequest(note.id))).noteId).toBe(note.id); } finally { upgraded.close(); }
  });

  it('T8 uses operation, material and storage identities explicitly and deduplicates bytes without overwriting names', async () => {
    const note = await repository.create({ title: 'resource', content: markdownContent('source') }); const sql = new SqlJsClient(db), library = new LibraryRepository(sql);
    const first = resourceRequest(note.id), second = resourceRequest(note.id); second.file.name = 'same.png';
    const one = await library.commitResource(first), two = await library.commitResource(second);
    expect(one.id).not.toBe(two.id); expect(two.assetId).toBe(one.assetId); expect((await library.listAttachments(note.id))).toHaveLength(1);
    expect(await library.commitResource(second)).toEqual(two); expect(await library.inspectResource(first)).toEqual(one);
    const rows = await sql.select<{ source: string }[]>('SELECT source FROM asset_records'); expect(rows).toEqual([{ source: first.file.source }]);
    expect((await sql.select('SELECT id,storage_id FROM document_resource_operations ORDER BY id'))).toHaveLength(2);
    expect((await repository.get(note.id)).content).toEqual(note.content); expect((await repository.get(note.id)).revision).toBe(1);
  });

  it('T8 record and association failure rolls back the entire SQLite operation', async () => {
    const note = await repository.create({ title: 'resource', content: markdownContent('source') }); const sql = new SqlJsClient(db), library = new LibraryRepository(sql), request = resourceRequest(note.id);
    db.run("CREATE TRIGGER resource_failure BEFORE INSERT ON asset_attachments BEGIN SELECT RAISE(ABORT,'association failure'); END");
    await expect(library.commitResource(request)).rejects.toThrow('association failure');
    for (const table of ['asset_records', 'asset_attachments', 'document_resource_operations']) expect(await sql.select(`SELECT * FROM ${table}`)).toEqual([]);
    db.run('DROP TRIGGER resource_failure'); expect((await library.commitResource(request)).id).toBe(request.id);
  });

  it('T8 legacy material authorization remains after deduplication while new document material IDs cannot bypass association reads',async()=>{
    const sql=new SqlJsClient(db),library=new LibraryRepository(sql),note=await repository.create({title:'target',content:markdownContent('keep')});
    const old=await library.create({originalFileName:'old.png',source:'mosaicmind-asset://'+crypto.randomUUID(),sha256:'c'.repeat(64),mimeType:'image/png',kind:'image',sizeBytes:123,projectId:null,domain:null});
    const reused=resourceRequest(note.id,'c'.repeat(64));await library.commitResource(reused);
    const fresh=resourceRequest(note.id,'d'.repeat(64));await library.commitResource(fresh);
    const query='SELECT count(*) AS total FROM asset_records a WHERE a.source=$1 AND a.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM document_resource_operations origin WHERE origin.id=a.id)';
    expect((await sql.select<{total:number}[]>(query,[old.source]))[0]!.total).toBe(1);
    expect((await sql.select<{total:number}[]>(query,[fresh.file.source]))[0]!.total).toBe(0);
    expect((await sql.select<{total:number}[]>(query,['mosaicmind-asset://'+crypto.randomUUID()]))[0]!.total).toBe(0);
  });

  it('T8 checks the complete fixed payload and never adopts another resource operation', async () => {
    const note = await repository.create({ title: 'resource', content: markdownContent('source') }); const library = new LibraryRepository(new SqlJsClient(db)), request = resourceRequest(note.id); await library.commitResource(request);
    await expect(library.commitResource({ ...request, file: { ...request.file, name: 'different.png' } })).rejects.toThrow('收据');
    await expect(library.commitResource({ ...request, noteId: crypto.randomUUID() })).rejects.toThrow('收据');
    await expect(library.commitResource({ ...resourceRequest(note.id), file: request.file })).rejects.toThrow('存储身份');
  });

  it('T8 refuses deleted, rich-text, absent and foreign-project targets without changing their source', async () => {
    const markdown = await repository.create({ title: 'md', content: markdownContent('keep') }); const legacy = await repository.create({ title: 'legacy', content: richTextFixture('keep') }); const library = new LibraryRepository(new SqlJsClient(db));
    await repository.setDeleted(markdown.id, true, 1);
    for (const noteId of [markdown.id, legacy.id, crypto.randomUUID()]) await expect(library.commitResource(resourceRequest(noteId))).rejects.toThrow('目标');
    const active = await repository.create({ title: 'active', content: markdownContent('keep too') }); await expect(library.commitResource({ ...resourceRequest(active.id), projectId: crypto.randomUUID() })).rejects.toThrow('目标');
    expect((await repository.get(active.id)).content).toEqual(active.content);
  });

  it('T8 preserves associated resources across new body revisions, history, undo and soft deletion', async () => {
    const note = await repository.create({ title: 'md', content: markdownContent('initial') }); const library = new LibraryRepository(new SqlJsClient(db)), request = resourceRequest(note.id); const receipt = await library.commitResource(request);
    await repository.save(note.id, { title: 'md', content: markdownContent(`![image](mosaicmind-resource:${receipt.id})`) }, 1);
    await repository.save(note.id, { title: 'md', content: markdownContent('initial') }, 2); await repository.setDeleted(note.id, true, 3);
    expect(await library.inspectResource(request)).toEqual(receipt); expect((await library.listAttachments(note.id))).toHaveLength(1); expect((await library.versions(note.id))).toHaveLength(4);
    expect(await library.commitResource(request)).toEqual(receipt);
  });

  it('T8 lost SQL response plus unavailable receipt retains the same request and reconciles without duplicates', async () => {
    const note = await repository.create({ title: 'md', content: markdownContent('source') }); const sql = new SqlJsClient(db); let failRead = false, lose = true;
    const transport: SqlClient = { select: async (query, values) => { if (failRead && query.includes('document_resource_operations')) throw new Error('offline'); return sql.select(query, values); }, execute: async (query, values) => { const result = await sql.execute(query, values); if (lose && query.startsWith('INSERT INTO document_resource_operations')) { lose = false; failRead = true; throw new Error('response lost'); } return result; } };
    const library = new LibraryRepository(transport); const files: ResourceFiles = { select: async () => [], prepare: async (item, id) => ({ ...resourceRequest(note.id).file, storageId: id, source: `mosaicmind-asset://${id}`, name: item.name }), verify: async () => undefined, discard: async () => undefined, inspect: async () => null };
    const sessionId = crypto.randomUUID();
    const tasks = createResourceTasks(library, () => ({ noteId: note.id, title: note.title, projectId: null, sessionId }), () => false, files); tasks.getState().receive([{ token: 'one', name: 'a.png', size: 123 }]); await tasks.getState().run(); const request = tasks.getState().items[0]!.request;
    expect(tasks.getState().items[0]!.status).toBe('未确认'); expect(await tasks.getState().flush()).toBe(false); failRead = false; await tasks.getState().run();
    expect(tasks.getState().items[0]!.status).toBe('就绪'); expect(tasks.getState().items[0]!.request).toBe(request);
    for (const table of ['asset_records', 'asset_attachments', 'document_resource_operations']) expect(await sql.select(`SELECT * FROM ${table}`)).toHaveLength(1);
  });
});
