import * as previewClient from '../services/markdownPreviewClient';
import { SqlJsClient,wasmPath } from './sqliteNoteRepository.fixtures';

import { analyzeMarkdown } from '../services/markdownPipeline';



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



  const recoveryStore = (port: MemoryDrafts) => createWorkspaceStore(repository, 60000, undefined, undefined, undefined, { port, resources: async () => [], verifyResource: async () => undefined });

  const startRecoveryDraft = async (port: MemoryDrafts, source = '\ufeff# 新草稿 🧩 e\u0301  \r\n末尾\r\n') => {
    const store = recoveryStore(port); await store.getState().createNote();
    store.getState().edit({ title: 'T10 draft', content: { ...markdownContent(source), textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } } });
    return store;
  };


  it('copies a fixed unsaved snapshot atomically, preserves source, placement and exact replay receipt', async () => {
    const origin = await repository.create({ title: '原文', content: markdownContent('已提交') });
    await repository.createFolder(null, '副本目标');
    const folder = (await repository.listFolders(null))[0]!;
    const content = { ...markdownContent('\uFEFF未保存 e\u0301 🧩  \r\n\r\n'), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
    const request = { operationId: crypto.randomUUID(), originId: origin.id, originCreatedAt: origin.createdAt, originRevision: origin.revision,
      projectId: null, folderId: folder.id, draft: { title: '新副本', content }, conversion: false };
    const result = await repository.copyDocument(request, []);
    expect(result.content).toEqual(content); expect(result.id).toBe(request.operationId);
    expect(await repository.documentOrigin(result.id)).toEqual({ originId: origin.id, title: origin.title, conversion: false });
    expect(await repository.get(origin.id)).toEqual(origin);
    expect(await repository.getOrganization(result.id)).toEqual({ folderId: folder.id, favorite: false });
    await repository.save(result.id, { title: '后续编辑', content: markdownContent('变化') }, 1);
    expect(await repository.copyDocument(request, [])).toEqual(result);
    await expect(repository.copyDocument({ ...request, draft: { ...request.draft, title: '不同请求' } }, [])).rejects.toThrow('重试操作与原请求不一致');
    expect((await repository.list('', 'notes')).length).toBe(2);
  });


  it.each(['stage', 'commit', 'resolve'])('recovers a durable fixed copy after lost %s response and restart without another copy', async phase => {
    vi.spyOn(previewClient, 'createMarkdownAnalyzer').mockReturnValue({ analyze: async request => ({ ...request, analysis: analyzeMarkdown(request.source, request.purpose) }), dispose() {} });
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().createNote();
    store.getState().edit({ title: '固定 A', content: { ...markdownContent('未保存 e\u0301 🧩  \r\n'), textFormat: { encoding: 'utf-8', bom: false, eol: 'crlf' } } });
    const request = store.getState().captureCopy()!;
    const method = phase === 'stage' ? 'stageCopy' : phase === 'commit' ? 'copyDocument' : 'resolveCopy';
    // The database effect happens, but its response is lost at the JS boundary.
    if (method === 'copyDocument') {
      const original = repository.copyDocument.bind(repository);
      vi.spyOn(repository, 'copyDocument').mockImplementationOnce(async (...args) => { await original(...args); throw new Error('lost commit receipt'); });
    } else {
      const original = repository[method].bind(repository);
      vi.spyOn(repository, method).mockImplementationOnce(async value => { await original(value); throw new Error('lost intent response'); });
    }
    expect(await store.getState().copyDocument(request)).toBe(false);
    expect(await store.getState().flushCopies()).toBe(false);
    store.getState().edit({ title: '后来 B', content: markdownContent('后续输入') });
    expect(store.getState().copyTask?.request.draft.title).toBe('固定 A（副本）');
    expect(store.getState().draft?.title).toBe('后来 B');
    store.getState().dispose();
    const restarted = createWorkspaceStore(repository, 60000);
    await restarted.getState().loadCopyIntent();
    const pending = restarted.getState().copyTask?.request;
    if (phase !== 'resolve') expect(pending).toEqual(request);
    const copied = await restarted.getState().copyDocument(pending ?? request);
    expect(copied, restarted.getState().copyTask?.detail).toBe(true);
    expect(await repository.pendingCopy()).toBeNull();
    expect((await repository.get(request.operationId)).content).toEqual(request.draft.content);
    expect((await repository.list('', 'notes')).length).toBe(2);
    expect(await restarted.getState().flushCopies()).toBe(true);
    restarted.getState().dispose(); vi.restoreAllMocks();
  });


  it('keeps recent IDs independent from titles, deletion and clearing', async () => {
    const origin = await repository.create({ title: '旧名称', content: markdownContent('') });
    expect(await repository.recent()).toEqual([]);
    await repository.recordRecent(origin.id);
    await repository.save(origin.id, { title: '新名称', content: origin.content }, 1);
    expect(await repository.recent(null)).toMatchObject([{ id: origin.id, title: '新名称' }]);
    await repository.clearRecent(null); expect(await repository.recent()).toEqual([]);
    expect((await repository.get(origin.id)).title).toBe('新名称');
  });


  it('rolls back copies with unavailable destinations or unauthorized resource IDs', async () => {
    const origin = await repository.create({ title: '原文', content: markdownContent() });
    const request = { operationId: crypto.randomUUID(), originId: origin.id, originCreatedAt: origin.createdAt, originRevision: 1,
      projectId: null, folderId: null, draft: { title: '拒绝', content: markdownContent() }, conversion: false };
    await expect(repository.copyDocument(request, [crypto.randomUUID()])).rejects.toThrow();
    expect(await repository.find(request.operationId)).toBeNull();
    await expect(repository.copyDocument({ ...request, folderId: crypto.randomUUID() }, [])).rejects.toThrow();
    expect(await repository.find(request.operationId)).toBeNull();
  });


  it('binds copied resources durably, authorizes nested copies and recovery without another note’s grants', async () => {
    const origin = await repository.create({ title: '附件原文', content: markdownContent() });
    const library = new LibraryRepository(new SqlJsClient(db));
    const resourceId = crypto.randomUUID();
    await library.commitResource({ id: resourceId, noteId: origin.id, projectId: null, file: { dimensions: null, storageId: resourceId, source: `mosaicmind-asset://${resourceId}`, name: 'fixture.txt', sha256: 'a'.repeat(64), size: 3, mime: 'text/plain', kind: 'attachment' } });
    const request = { operationId: crypto.randomUUID(), originId: origin.id, originCreatedAt: origin.createdAt, originRevision: 1,
      projectId: null, folderId: null, draft: { title: '资源副本', content: markdownContent(`[附件](mosaicmind-resource:${resourceId})\n`) }, conversion: false };
    const copy = await repository.copyDocument(request, [resourceId]);
    expect((await library.listAttachments(copy.id)).length).toBe(1);
    const client = new SqlJsClient(db);
    expect(await client.select('SELECT id FROM document_resource_bindings WHERE note_id=$1', [copy.id])).toEqual([{ id: resourceId }]);
    const nested = await repository.copyDocument({ ...request, operationId: crypto.randomUUID(), originId: copy.id, originCreatedAt: copy.createdAt }, [resourceId]);
    expect(await client.select('SELECT id FROM document_resource_bindings WHERE note_id=$1', [nested.id])).toEqual([{ id: resourceId }]);
    const other = await repository.create({ title: '无授权', content: markdownContent() });
    await expect(repository.copyDocument({ ...request, operationId: crypto.randomUUID(), originId: other.id, originCreatedAt: other.createdAt }, [resourceId])).rejects.toThrow();
  });

  it('T11 pages metadata without transferring bodies, rejects cross-document/stale cursors and loads details on demand', async () => {
    const note = await repository.create({ title: 'history', content: markdownContent('1') });
    for(let i=2;i<=45;i++) await repository.save(note.id,{title:String(i),content:markdownContent(String(i))},i-1);
    const sql = new SqlJsClient(db), reads:string[]=[];
    const library = new LibraryRepository({execute:sql.execute.bind(sql),select:async <T,>(query:string,values?:unknown[])=>{reads.push(query);return sql.select<T>(query,values);}});
    const first=await library.historyPage(note.id);expect(first.items.map(i=>i.revision)).toEqual(Array.from({length:20},(_,i)=>45-i));
    expect(reads.every(query=>!query.includes('SELECT *'))).toBe(true);
    const second=await library.historyPage(note.id,first.next);expect(second.items.at(-1)?.revision).toBe(6);
    expect((await library.historyPage(note.id,second.next)).items.map(i=>i.revision)).toEqual([5,4,3,2,1]);
    await expect(library.historyPage(crypto.randomUUID(),first.next)).rejects.toThrow('失效');
    await expect(library.historyPage(note.id,{...first.next!,before:NaN})).rejects.toThrow();
    await repository.save(note.id,{title:'new',content:markdownContent('new')},45);await expect(library.historyPage(note.id,first.next)).rejects.toThrow('失效');
    const page=await library.historyPage(note.id);db.run('DELETE FROM note_versions WHERE note_id=? AND revision=1',[note.id]);await expect(library.historyPage(note.id,page.next)).rejects.toThrow('失效');
  });

  it('T11 captures A→B→A and title-only/format-only revisions with distinct metadata in the same transaction', async () => {
    const content=markdownContent('A'), note=await repository.create({title:'one',content});
    await repository.save(note.id,{title:'one',content:markdownContent('B')},1);
    await repository.save(note.id,{title:'one',content},2);
    await repository.save(note.id,{title:'two',content},3);
    await repository.save(note.id,{title:'two',content:{...content,textFormat:{...content.textFormat,bom:true}}},4);
    const sql=new SqlJsClient(db),rows=await sql.select<{revision:number;content_hash:string;snapshot_hash:string;hash_state:string}[]>('SELECT revision,content_hash,snapshot_hash,hash_state FROM note_versions ORDER BY revision');
    expect(rows).toHaveLength(5);expect(rows.every(r=>r.hash_state==='verified-v1')).toBe(true);expect(rows[0]?.content_hash).toBe(rows[2]?.content_hash);expect(rows[2]?.content_hash).toBe(rows[3]?.content_hash);expect(rows[2]?.snapshot_hash).not.toBe(rows[3]?.snapshot_hash);expect(rows[3]?.content_hash).not.toBe(rows[4]?.content_hash);
    expect(await sql.select('SELECT * FROM note_commit_envelopes')).toEqual([]);
  });

  it('T11 restores exact BOM/FEFF/CRLF/Unicode/whitespace as a new revision and protects pre/target/result histories',async()=>{
    const port=new MemoryDrafts(),store=await startRecoveryDraft(port);await store.getState().save();
    const id=store.getState().active!.id,library=new LibraryRepository(new SqlJsClient(db));const selected=await library.historyDetail(id,(await library.historyPage(id)).items[0]!.id);
    store.getState().edit({title:'changed',content:markdownContent('B\n')});await store.getState().save();
    const before=store.getState().session!;expect(await store.getState().restoreHistory(selected,{sessionId:before.sessionId,revision:3,version:before.localVersion})).toBe(true);
    expect((await repository.get(id)).revision).toBe(4);expect((await repository.get(id)).content).toEqual(selected.content);
    const rows=await new SqlJsClient(db).select<{revision:number;protected_until:string;reason:string;restored_from:string}[]>('SELECT revision,protected_until,reason,restored_from FROM note_versions WHERE note_id=$1 ORDER BY revision',[id]);
    expect(rows.filter(r=>r.protected_until).map(r=>r.revision)).toEqual([2,3,4]);expect(rows[3]).toMatchObject({reason:'history_restore',restored_from:selected.id});
    const next=store.getState().session!;expect(await store.getState().restoreHistory(selected,{sessionId:next.sessionId,revision:4,version:next.localVersion})).toBe(true);expect((await repository.get(id)).revision).toBe(5);store.getState().dispose();
  });
});
