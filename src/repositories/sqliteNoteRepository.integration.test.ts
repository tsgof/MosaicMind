import * as previewClient from '../services/markdownPreviewClient';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { richTextFixture } from '../test/fixtures/noteFidelity';
import { contentPlainText } from '../services/prepareNote';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import organizationMigration from '../../src-tauri/migrations/0010_note_organization.sql?raw';
import importMigration from '../../src-tauri/migrations/0011_markdown_import.sql?raw';
import resourceMigration from '../../src-tauri/migrations/0012_document_resources.sql?raw';
import recoveryMigration from '../../src-tauri/migrations/0013_draft_recovery_copies.sql?raw';
import historyMigration from '../../src-tauri/migrations/0014_note_history.sql?raw';
import backupMigration from '../../src-tauri/migrations/0015_document_backups.sql?raw';
import workflowMigration from '../../src-tauri/migrations/0016_document_workflow.sql?raw';
import { MemoryDrafts } from '../test/memoryDrafts';
import type { DraftRecord } from '../domain/draftRecovery';
import { createResourceTasks, type ResourceFiles } from '../services/documentResources';
import type { PreparedResource, ResourceRequest } from '../domain/documentResources';
import { createMarkdownImport, decodeMarkdownBytes, type MarkdownFilePort } from '../services/markdownImport';
import { BackupRepository } from './backupRepository';
import { decodeBackup } from '../domain/backup';
import { type RepositoryError } from '../domain/notes';
import { SqliteNoteRepository, type SqlClient } from './sqliteNoteRepository';
import { createWorkspaceStore } from '../state/workspace';
import { damagedContents, legacyRichDocument, markdownSources } from '../test/fixtures/noteFidelity';
import { markdownContent, richTextContent } from '../domain/noteContent';
import { LibraryRepository } from './libraryRepository';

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

// Explicit v9/v10 test fixture writer: uses those releases' original atomic INSERT. Production
// never falls back when migration 14 is missing. This preserves the actual old upgrade boundary.
class LegacySqlJsClient extends SqlJsClient {
  override execute(sql: string, values?: unknown[]) {
    return sql.startsWith('INSERT INTO note_commit_envelopes')
      ? super.execute('INSERT INTO note_operations(operation_id,request_json) VALUES($1,$2) ON CONFLICT(operation_id) DO NOTHING', values?.slice(0,2))
      : super.execute(sql,values);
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
  it.each(['dirty','hold','saving','error','composition','stale','deleted'])('T11 preserves the current draft and refuses restoration in %s state',async phase=>{
    const port=new MemoryDrafts(),store=await startRecoveryDraft(port);await store.getState().save();const s=store.getState().session!,id=s.noteId;
    const detail=await new LibraryRepository(new SqlJsClient(db)).historyDetail(id,(await new LibraryRepository(new SqlJsClient(db)).historyPage(id)).items[0]!.id);
    const expected={sessionId:s.sessionId,revision:s.baseRevision,version:s.localVersion};
    if(phase==='dirty')store.getState().edit({title:'保留',content:markdownContent('new visible')});
    if(phase==='hold'){s.recoveryHold=true;store.setState({recoveryHold:true});}if(phase==='saving'||phase==='error')store.setState({saveStatus:phase==='saving'?'saving':'error'});
    if(phase==='composition')s.composing=true;if(phase==='stale')expected.revision--;if(phase==='deleted')store.setState({active:{...store.getState().active!,deletedAt:'deleted'}});
    const draft=structuredClone(store.getState().draft);expect(await store.getState().restoreHistory(detail,expected)).toBe(false);expect(store.getState().draft).toEqual(draft);expect((await repository.get(id)).revision).toBe(2);store.getState().dispose();
  });
  it('T11 external revision/deletion and changed selected bytes are rejected by the atomic restore guard',async()=>{
    const note=await repository.create({title:'A',content:markdownContent('A')}),library=new LibraryRepository(new SqlJsClient(db)),detail=await library.historyDetail(note.id,(await library.historyPage(note.id)).items[0]!.id);
    const restore={versionId:detail.id,revision:1,createdAt:note.createdAt,projectId:null,raw:detail.raw};await repository.save(note.id,{title:'B',content:markdownContent('B')},1);
    await expect(repository.save(note.id,{title:'A',content:markdownContent('A')},1,crypto.randomUUID(),restore)).rejects.toMatchObject({kind:'conflict'});
    await expect(repository.save(note.id,{title:'A',content:markdownContent('forged')},2,crypto.randomUUID(),restore)).rejects.toMatchObject({kind:'conflict'});
    await repository.setDeleted(note.id,true,2);await expect(repository.save(note.id,{title:'A',content:markdownContent('A')},3,crypto.randomUUID(),restore)).rejects.toMatchObject({kind:'conflict'});
    expect((await repository.get(note.id)).revision).toBe(3);
  });
  it('T11 verifies legacy TipTap without rewriting it; unknown protocols, damaged hashes and collision injection remain read-only',async()=>{
    const sql=new SqlJsClient(db),id=crypto.randomUUID(),raw=JSON.stringify(legacyRichDocument);await sql.execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)',[id,'legacy',raw,'old',new Date().toISOString()]);
    const library=new LibraryRepository(sql),item=(await library.historyPage(id)).items[0]!;const detail=await library.historyDetail(id,item.id);expect(detail.content?.format).toBe('tiptap');
    expect((await sql.select<{content_json:string}[]>('SELECT content_json FROM note_versions WHERE id=$1',[item.id]))[0]?.content_json).toBe(raw);
    await sql.execute("UPDATE note_versions SET content_hash=$1 WHERE id=$2",['0'.repeat(64),item.id]);expect((await library.historyDetail(id,item.id)).issue).toContain('哈希不匹配');
    await sql.execute("UPDATE note_versions SET content_json=$1,hash_state='pending-v1',content_hash=NULL,snapshot_hash=NULL WHERE id=$2",['{"format":"markdown","schemaVersion":999}',item.id]);expect((await library.historyDetail(id,item.id)).content).toBeNull();
    expect((await sql.select<{content_hash:null}[]>('SELECT content_hash FROM note_versions WHERE id=$1',[item.id]))[0]?.content_hash).toBeNull();
  });
  it('T11 a lost restore response and restart reconcile the exact original intent without duplicate restoration; newer visible input survives',async()=>{
    const port=new MemoryDrafts(),store=await startRecoveryDraft(port);await store.getState().save();const id=store.getState().active!.id,lib=new LibraryRepository(new SqlJsClient(db));
    const selected=await lib.historyDetail(id,(await lib.historyPage(id)).items.at(-1)!.id);const s=store.getState().session!;
    port.afterBodyWrite=async()=>{store.getState().edit({title:'newer',content:markdownContent('最新输入')});throw new Error('lost response');};
    expect(await store.getState().restoreHistory(selected,{sessionId:s.sessionId,revision:s.baseRevision,version:s.localVersion})).toBe(false);
    expect(store.getState().draft?.content).toEqual(markdownContent('最新输入'));await store.getState().checkpointDraft();const original=[...port.records.values()].find(r=>r.pending)!;expect(original.pending?.historyRestore?.versionId).toBe(selected.id);
    store.getState().dispose();port.afterBodyWrite=async()=>undefined;
    const restarted=recoveryStore(port);await restarted.getState().initialize();expect((await repository.get(id)).revision).toBe(3);const entry=restarted.getState().draftRecovery!.store.getState().entries.find(e=>e.record.sessionId===original.sessionId)!;expect(entry.state).toBe('ready');expect(entry.record.pending).toBeNull();expect(entry.record.draft.content).toEqual(markdownContent('最新输入'));restarted.getState().dispose();
  });
  it('T11 injected equal hashes never merge distinct histories or authorize different restore bytes',async()=>{
    const note=await repository.create({title:'same',content:markdownContent('A')}),sql=new SqlJsClient(db),library=new LibraryRepository(sql);
    const original=await library.historyDetail(note.id,(await library.historyPage(note.id)).items[0]!.id);
    await repository.save(note.id,{title:'same',content:markdownContent('B')},1);
    await sql.execute('UPDATE note_versions SET content_hash=$1,snapshot_hash=$2 WHERE note_id=$3 AND revision=2',[original.contentHash,original.snapshotHash,note.id]);
    const page=await library.historyPage(note.id);expect(page.items.map(v=>v.revision)).toEqual([2,1]);expect(new Set(page.items.map(v=>v.contentHash)).size).toBe(1);
    expect((await library.historyDetail(note.id,page.items[0]!.id)).issue).toContain('哈希不匹配');
    await expect(repository.save(note.id,{title:'same',content:markdownContent('B')},2,crypto.randomUUID(),{versionId:original.id,revision:1,createdAt:note.createdAt,projectId:null,raw:original.raw})).rejects.toMatchObject({kind:'conflict'});
    expect((await repository.get(note.id)).revision).toBe(2);expect((await library.historyPage(note.id)).range.count).toBe(2);
  });
  it('T11 fixed restore retries return the original exact receipt after later revisions and reject changed requests',async()=>{
    const note=await repository.create({title:'A',content:markdownContent('A')}),library=new LibraryRepository(new SqlJsClient(db));
    const selected=await library.historyDetail(note.id,(await library.historyPage(note.id)).items[0]!.id);
    await repository.save(note.id,{title:'B',content:markdownContent('B')},1);
    const operation=crypto.randomUUID(),draft={title:'A',content:markdownContent('A')},restore={versionId:selected.id,revision:1,createdAt:note.createdAt,projectId:null,raw:selected.raw};
    const result=await repository.save(note.id,draft,2,operation,restore);expect(result.revision).toBe(3);
    await repository.save(note.id,{title:'C',content:markdownContent('C')},3);
    expect(await repository.save(note.id,draft,2,operation,restore)).toEqual(result);
    await expect(repository.save(note.id,{title:'changed',content:markdownContent('forbidden')},2,operation,restore)).rejects.toMatchObject({kind:'invalid'});
    expect((await repository.get(note.id)).revision).toBe(4);expect((await library.historyPage(note.id)).range.count).toBe(4);
  });
  it('T10 checkpoints a new unsaved draft without touching content, revision, history or operation receipts', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port), sql = new SqlJsClient(db);
    const before = await sql.select('SELECT * FROM note_operations ORDER BY operation_id');
    expect(await store.getState().checkpointDraft()).toBe(true);
    const record = [...port.records.values()][0]!;
    expect(record.draft).toEqual(store.getState().draft);
    expect((await repository.get(record.noteId)).content).toEqual(markdownContent());
    expect(await sql.select('SELECT * FROM note_operations ORDER BY operation_id')).toEqual(before);
    expect((await sql.select<unknown[]>('SELECT * FROM note_versions')).length).toBe(1);
    store.getState().dispose();
  });
  it('T10 never calls Repository save before complete durable intent; retry retains the old payload while visible input advances', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port), save = vi.spyOn(repository, 'save');
    port.failWrite = true;
    expect(await store.getState().save()).toBe(false); expect(save).not.toHaveBeenCalled();
    port.failWrite = false;
    db.run("CREATE TRIGGER t10_save_failure BEFORE UPDATE ON notes BEGIN SELECT RAISE(ABORT,'t10_failure'); END");
    expect(await store.getState().save()).toBe(false);
    const first = structuredClone(save.mock.calls[0]!), id = store.getState().active!.id;
    const newer = { title: 'new visible', content: markdownContent('更晚正文\n') };
    store.getState().edit(newer); await store.getState().checkpointDraft();
    const record = [...port.records.values()][0]!;
    expect(record.pending?.draft).toEqual(first[1]); expect(record.draft).toEqual(newer);
    db.run('DROP TRIGGER t10_save_failure'); expect(await store.getState().save()).toBe(true);
    expect(save.mock.calls[1]).toEqual(first);
    expect((await repository.get(id)).revision).toBe(3);
    expect((await repository.get(id)).content).toEqual(newer.content);
    store.getState().dispose();
  });
  it('T10 receipt reconciliation after a committed but lost response preserves a later visible draft and never repeats the revision', async () => {
    const port = new MemoryDrafts(), store = await startRecoveryDraft(port);
    const real = repository.save.bind(repository);
    let entered!: () => void, release!: () => void;
    const arrived = new Promise<void>(resolve => { entered = resolve; }), held = new Promise<void>(resolve => { release = resolve; });
    const save = vi.spyOn(repository, 'save').mockImplementationOnce(async (...args) => { await real(...args); entered(); await held; throw new Error('Response lost after commit'); });
    const firstSaving = store.getState().save(); await arrived;
    const source = '\ufeff# 更晚 🧩 e\u0301  \r\n\r\n';
    store.getState().edit({ title: 'newer', content: { ...markdownContent(source), textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } } });
    await store.getState().checkpointDraft(); release(); expect(await firstSaving).toBe(false);
    const record = structuredClone([...port.records.values()][0]!); store.getState().dispose();
    expect(record.pending?.draft.content).not.toEqual(record.draft.content);
    const reopened = recoveryStore(port); await reopened.getState().initialize();
    const entry = reopened.getState().draftRecovery!.store.getState().entries[0]!;
    expect(entry.state).toBe('ready'); expect(entry.record.pending).toBeNull(); expect(entry.record.baseRevision).toBe(2);
    expect(save).toHaveBeenCalledTimes(1);
    await reopened.getState().restoreDraft(record.sessionId, false);
    expect(reopened.getState().draft).toEqual(record.draft); expect(reopened.getState().recoveryHold).toBe(true);
    expect(await reopened.getState().save()).toBe(false); expect((await repository.get(record.noteId)).revision).toBe(2);
    expect(await reopened.getState().save(true)).toBe(true); expect((await repository.get(record.noteId)).revision).toBe(3);
    const sql = new SqlJsClient(db);
    expect((await sql.select<unknown[]>('SELECT * FROM note_operations WHERE operation_id=$1', [record.pending!.operationId])).length).toBe(1);
    expect((await sql.select<unknown[]>('SELECT * FROM note_versions WHERE note_id=$1', [record.noteId])).length).toBe(3);
    reopened.getState().dispose();
  });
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
    const tasks = createResourceTasks(library, () => ({ noteId: note.id, title: note.title, projectId: null }), () => false, files); tasks.getState().receive([{ token: 'one', name: 'a.png', size: 123 }]); await tasks.getState().run(); const request = tasks.getState().items[0]!.request;
    expect(tasks.getState().items[0]!.status).toBe('未确认'); expect(await tasks.getState().flush()).toBe(false); failRead = false; await tasks.getState().run();
    expect(tasks.getState().items[0]!.status).toBe('就绪'); expect(tasks.getState().items[0]!.request).toBe(request);
    for (const table of ['asset_records', 'asset_attachments', 'document_resource_operations']) expect(await sql.select(`SELECT * FROM ${table}`)).toHaveLength(1);
  });

  it('T7 upgrades a serialized v10 SQLite database without changing any content, versions, receipts, organization or settings', async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmPath }); const old = new SQL.Database();
    for (const step of [migration, operationsMigration, restoreMigration, coreMigration, libraryMigration, aiMigration, explorerMigration, viewLayoutsMigration, explorerHistoryMigration, organizationMigration]) old.run(step);
    const oldSql = new LegacySqlJsClient(old), oldRepo = new SqliteNoteRepository(oldSql);
    const note = await oldRepo.create({ title: 'v10 中文', content: markdownContent('原正文 🧩\r\n  ') });
    await oldRepo.createFolder(null, '旧文件夹'); const folder = (await oldRepo.listFolders(null))[0]!; await oldRepo.organize(note.id, { folderId: folder.id, favorite: true });
    await oldSql.execute('INSERT INTO app_settings(key,value_json) VALUES($1,$2)', ['markdown.editor.appearance.v1', '{"font":"serif"}']);
    const tables = ['notes', 'note_versions', 'note_operations', 'note_organization', 'folders', 'app_settings'];
    const before = await Promise.all(tables.map(table => oldSql.select(`SELECT * FROM ${table}`)));
    const bytes = old.export(); old.close(); const reopened = new SQL.Database(bytes);
    try {
      reopened.run(importMigration); const upgraded = new LegacySqlJsClient(reopened);
      expect(await Promise.all(tables.map(table => upgraded.select(`SELECT * FROM ${table}`)))).toEqual(before);
      expect((await new SqliteNoteRepository(upgraded).create({ title: '升级后导入', content: markdownContent('新的导入') }, crypto.randomUUID(), { projectId: null, folderId: folder.id })).content).toEqual(markdownContent('新的导入'));
    } finally { reopened.close(); }
  });

  it('T7 atomically imports the complete content, index, history and target relation; retries return an exact receipt', async () => {
    const sql = new SqlJsClient(db);
    const folderId = crypto.randomUUID(); await repository.createFolder(null, '导入目标', folderId);
    const target = { projectId: null, folderId };
    const content = decodeMarkdownBytes(new TextEncoder().encode('\uFEFF\uFEFF---\r\ntitle: 中文 🧩 e\u0301\r\n---\r\n\t尾随  \r\n```custom\r\n# literal\r\n```\r\n[ref][id]\r\n[id]: ../别篇.md\r\n<script>原文</script>'));
    const draft = { title: '同名', content }, operationId = crypto.randomUUID();
    const note = await repository.create(draft, operationId, target);
    expect(await repository.get(note.id)).toMatchObject({ content, projectId: null });
    // sql.js's row TextDecoder strips leading FEFF; compare SQLite bytes to cover that boundary.
    expect((await sql.select<{ value: string }[]>('SELECT hex(plain_text) AS value FROM notes WHERE id=$1', [note.id]))[0]?.value).toBe(Buffer.from(content.source).toString('hex').toUpperCase());
    expect(await repository.getOrganization(note.id)).toEqual({ folderId, favorite: false });
    expect((await new LibraryRepository(sql).versions(note.id))[0]?.content).toEqual(content);
    await repository.save(note.id, { title: '随后编辑', content: markdownContent('编辑后') }, 1);
    expect(await repository.create(draft, operationId, target)).toEqual(note);
    expect(await repository.inspectImport(draft, operationId, target)).toEqual(note);
    await expect(repository.create({ ...draft, title: '不同 payload' }, operationId, target)).rejects.toThrow('重试操作');
    expect((await repository.list('编辑后', 'notes', null)).map(n => n.id)).toContain(note.id);
  });

  it('T7 target deletion, foreign folder and atomic organization failure leave no note, history or receipt', async () => {
    const sql = new SqlJsClient(db), folderId = crypto.randomUUID(); await repository.createFolder(null, '删除目标', folderId);
    await repository.deleteFolder(folderId, null);
    const op = crypto.randomUUID(), draft = { title: '失败', content: markdownContent('不能产生半成品') };
    await expect(repository.create(draft, op, { projectId: null, folderId })).rejects.toThrow('目标');
    await expect(repository.create({ ...draft, projectId: crypto.randomUUID() }, crypto.randomUUID(), { projectId: crypto.randomUUID(), folderId: null })).rejects.toThrow();
    db.run("CREATE TRIGGER import_org_failure BEFORE INSERT ON note_organization BEGIN SELECT RAISE(ABORT,'simulated_failure'); END");
    await expect(repository.create(draft, op, { projectId: null, folderId: null })).rejects.toThrow();
    expect(await sql.select('SELECT * FROM notes')).toEqual([]); expect(await sql.select('SELECT * FROM note_versions')).toEqual([]); expect(await sql.select('SELECT * FROM note_operations')).toEqual([]);
    db.run('DROP TRIGGER import_org_failure');
    expect((await repository.create(draft, op, { projectId: null, folderId: null })).id).toBe(op);
  });

  it('T7 response loss and receipt-read failure reconcile without duplication or any newer revision substitution', async () => {
    const sql = new SqlJsClient(db), id = crypto.randomUUID(), target = { projectId: null, folderId: null }, draft = { title: '响应丢失', content: markdownContent('原请求') };
    let lose = true;
    const unstable = new SqliteNoteRepository({
      select: (...args) => sql.select(...args),
      execute: async (...args) => { const result = await sql.execute(...args); if (lose) { lose = false; throw new Error('response_lost'); } return result; },
    });
    await expect(unstable.create(draft, id, target)).rejects.toThrow('response_lost');
    const exact = await unstable.inspectImport(draft, id, target); expect(exact?.revision).toBe(1);
    await repository.save(id, { title: '外部更新', content: markdownContent('外部') }, 1);
    expect(await unstable.create(draft, id, target)).toEqual(exact);
    expect((await sql.select<unknown[]>('SELECT * FROM notes')).length).toBe(1);
  });

  it('T7 committed import with unavailable receipt stays unknown until a read-only reconciliation succeeds', async () => {
    const sql = new SqlJsClient(db); let receiptUnavailable = true, writes = 0;
    const backend = new SqliteNoteRepository({
      select: (query, values) => { if (receiptUnavailable && query.includes('FROM note_operations')) throw new Error('receipt_unavailable'); return sql.select(query, values); },
      execute: (...args) => { writes++; return sql.execute(...args); },
    });
    const port: MarkdownFilePort = { pick: async () => [{ token: 'one', name: '原文.md', label: '1', size: 20 }], read: async () => '完整原文 🧩\r\n  ', release: async () => undefined };
    const importer = createMarkdownImport(backend, async () => undefined, port); await importer.getState().choose({ projectId: null, folderId: null }); await importer.getState().run();
    expect(importer.getState().items[0]?.status).toBe('未确认'); expect(await importer.getState().flush()).toBe(false);
    expect((await sql.select<unknown[]>('SELECT * FROM notes')).length).toBe(1);
    receiptUnavailable = false; await importer.getState().run();
    expect(writes).toBe(1); expect(importer.getState().items[0]?.status).toBe('成功'); expect(await importer.getState().flush()).toBe(true);
  });

  it('T7 validates live project and matching folder in the same import transaction', async () => {
    const { CoreRepository } = await import('./coreRepository'); const sql = new SqlJsClient(db), core = new CoreRepository(sql);
    const workspace = await core.createWorkspace('T7'); const project = await core.createProject({ workspaceId: workspace.id, name: '目标' });
    const other = await core.createProject({ workspaceId: workspace.id, name: '其他' }); const folder = crypto.randomUUID(); await repository.createFolder(other.id, '外部文件夹', folder);
    const draft = { projectId: project.id, title: '目标失效', content: markdownContent('原文不改投') }, op = crypto.randomUUID();
    await expect(repository.create(draft, op, { projectId: project.id, folderId: folder })).rejects.toThrow('导入目标');
    await sql.execute("UPDATE projects SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=$1", [project.id]);
    await expect(repository.create(draft, op, { projectId: project.id, folderId: null })).rejects.toThrow('导入目标');
    expect(await repository.inspectImport(draft, op, { projectId: project.id, folderId: null })).toBeNull();
    expect(await sql.select('SELECT * FROM notes')).toEqual([]);
  });

  it.each(['dirty', 'saving', 'failure', 'conflict'])('T7 preserves the current session and fixed retry request while %s', async phase => {
    const sql = new SqlJsClient(db); const calls: unknown[][] = []; let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let fail = phase === 'failure';
    const backend = new SqliteNoteRepository({ select: (...args) => sql.select(...args), execute: async (...args) => {
      if (args[0].startsWith('INSERT INTO note_commit_envelopes') && String(args[1]?.[1]).includes('"kind":"save"')) {
        calls.push(structuredClone(args)); if (phase === 'saving') await gate; if (fail) throw new Error('save_failure');
      }
      return sql.execute(...args);
    } });
    const port: MarkdownFilePort = { pick: async () => [{ token: 'one', name: '导入.md', label: '1 · 导入.md', size: 6 }], read: async () => '导入正文', release: async () => undefined };
    const store = createWorkspaceStore(backend, 60000, port); await store.getState().setProjectId(null); await store.getState().createNote();
    const active = store.getState().active!; store.getState().edit({ title: '草稿', content: markdownContent('未保存草稿 🧩') });
    if (phase === 'conflict') await repository.save(active.id, { title: '外部', content: markdownContent('外部') }, 1);
    const saving = phase === 'dirty' ? null : store.getState().save();
    if (phase !== 'dirty' && phase !== 'saving') await saving;
    const session = store.getState().session, draft = store.getState().draft, pending = structuredClone(calls[0]);
    await store.getState().markdownImport.getState().choose({ projectId: null, folderId: null });
    await store.getState().markdownImport.getState().run();
    expect(store.getState().session).toBe(session); expect(store.getState().draft).toBe(draft); expect(store.getState().active?.id).toBe(active.id);
    expect(store.getState().markdownImport.getState().items[0]?.status).toBe('成功');
    if (phase === 'failure' || phase === 'conflict') {
      await store.getState().openNote(store.getState().markdownImport.getState().items[0]!.documentId!); expect(store.getState().active?.id).toBe(active.id);
      expect(calls.every(call => JSON.stringify(call) === JSON.stringify(pending))).toBe(true);
    }
    fail = false; release(); if (saving) await saving;
    if (phase === 'failure') { await store.getState().save(); expect(calls.at(-1)).toEqual(pending); }
    store.getState().dispose();
  });

  it('T7 in-flight import keeps its original target when project filters change', async () => {
    const folderId = crypto.randomUUID(); await repository.createFolder(null, '固定', folderId);
    let release!: (text: string) => void; const reading = new Promise<string>(resolve => { release = resolve; });
    const port: MarkdownFilePort = { pick: async () => [{ token: 'one', name: '固定.md', label: '1', size: 10 }], read: () => reading, release: async () => undefined };
    const store = createWorkspaceStore(repository, 60000, port); await store.getState().setProjectId(null);
    await store.getState().markdownImport.getState().choose({ projectId: null, folderId }); const running = store.getState().markdownImport.getState().run();
    await store.getState().setProjectId(crypto.randomUUID()); release('固定正文'); await running;
    const id = store.getState().markdownImport.getState().items[0]!.documentId!;
    expect((await repository.get(id)).projectId).toBeNull(); expect(await repository.getOrganization(id)).toEqual({ folderId, favorite: false }); expect(store.getState().notes).toEqual([]);
    store.getState().dispose();
  });

  it.each(markdownSources)('stores/reopens the full authoritative source, metadata, versions and exact receipt: %j', async source => {
    const content = { ...markdownContent(source), textFormat: { ...markdownContent(source).textFormat, bom: true } };
    const created = await repository.create({ title: '原名', content, ...{ plainText: '伪造索引' } });
    const operationId = crypto.randomUUID();
    const saved = await repository.save(created.id, { title: '仅重命名', content }, 1, operationId);
    expect(saved.content).toEqual(content);
    expect(saved.plainText).toBe(source);
    const raw = await new SqlJsClient(db).select<{ content_json: string; plain_text: string }[]>('SELECT content_json,plain_text FROM notes WHERE id=$1', [created.id]);
    expect(JSON.parse(raw[0]!.content_json)).toEqual(content);
    expect(raw[0]!.plain_text).toBe(source);
    expect((await new LibraryRepository(new SqlJsClient(db)).versions(created.id)).map(version => version.content)).toEqual([content, content]);
    await repository.save(created.id, { title: '其他写入者', content: markdownContent('外部正文') }, 2);
    expect(await repository.save(created.id, { title: '仅重命名', content }, 1, operationId)).toEqual(saved);
    const SQL = await initSqlJs({ locateFile: () => wasmPath });
    const reopened = new SQL.Database(db.export());
    try { expect((await new SqliteNoteRepository(new SqlJsClient(reopened)).get(created.id)).content).toEqual(markdownContent('外部正文')); }
    finally { reopened.close(); }
  });

  it('reads legacy current/history/old receipts without rewriting historical JSON', async () => {
    const id = crypto.randomUUID();
    const oldJson = JSON.stringify(legacyRichDocument);
    const sql = new SqlJsClient(db);
    await sql.execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)', [id, '旧格式', oldJson, '旧索引', new Date().toISOString()]);
    expect((await repository.get(id)).content).toEqual(richTextContent(legacyRichDocument));
    expect((await sql.select<{ content_json: string }[]>('SELECT content_json FROM notes WHERE id=$1', [id]))[0]!.content_json).toBe(oldJson);
    expect((await new LibraryRepository(sql).versions(id))[0]!.content).toEqual(richTextContent(legacyRichDocument));
    const operationId = crypto.randomUUID();
    const deleted = await repository.setDeleted(id, true, 1, operationId);
    // Before 0007 receipts did not include project_id; this is still a valid precise result.
    const receipt = (await sql.select<{ result_json: string }[]>('SELECT result_json FROM note_operations WHERE operation_id=$1', [operationId]))[0]!;
    const oldReceipt = JSON.parse(receipt.result_json) as Record<string, unknown>;
    delete oldReceipt.project_id;
    await sql.execute('UPDATE note_operations SET result_json=$1 WHERE operation_id=$2', [JSON.stringify(oldReceipt), operationId]);
    await repository.setDeleted(id, false, 2);
    const retried = await repository.setDeleted(id, true, 1, operationId);
    expect(retried).toMatchObject({ revision: 2, content: deleted.content, deletedAt: deleted.deletedAt });
    expect((await repository.get(id)).revision).toBe(3);
    expect((await sql.select<{ content_json: string }[]>('SELECT content_json FROM notes WHERE id=$1', [id]))[0]!.content_json).toBe(oldJson);
  });

  it.each(damagedContents)('leaves damaged records untouched and blocks opening them without losing the active session: %s', async json => {
    const good = await repository.create({ title: '有效', content: markdownContent('当前草稿  \n') });
    const bad = await repository.create({ title: '损坏', content: markdownContent() });
    // Deliberate on-disk corruption simulation, including malformed JSON normally rejected by CHECK.
    db.run('PRAGMA ignore_check_constraints=ON');
    db.run('UPDATE notes SET content_json=? WHERE id=?', [json, bad.id]);
    db.run('PRAGMA ignore_check_constraints=OFF');
    const store = createWorkspaceStore(repository, 60000);
    await store.getState().openNote(good.id);
    await store.getState().openNote(bad.id);
    expect(store.getState().active?.id).toBe(good.id);
    expect(store.getState().draft?.content).toEqual(good.content);
    expect(store.getState().rowErrors[bad.id]).toContain('原始记录已保留');
    expect(await repository.list('', 'notes')).toHaveLength(2);
    expect((await new SqlJsClient(db).select<{ content_json: string }[]>('SELECT content_json FROM notes WHERE id=$1', [bad.id]))[0]!.content_json).toBe(json);
    store.getState().dispose();
  });

  it('refuses v1 backup if any live or deleted Markdown exists, retaining legacy v1 read/restore', async () => {
    await repository.create({ title: '旧笔记', content: richTextFixture('保留') });
    const backups = new BackupRepository(new SqlJsClient(db));
    const v1 = await backups.export();
    expect((await decodeBackup(v1)).notes[0]!.document).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '保留' }] }] });
    const md = await repository.create({ title: 'Markdown', content: markdownContent('不能遗漏') });
    await expect(backups.export()).rejects.toThrow(/v1 备份不支持 Markdown/);
    await repository.setDeleted(md.id, true, 1);
    await expect(backups.export()).rejects.toThrow(/v1 备份不支持 Markdown/);
    expect(await backups.restore(v1, crypto.randomUUID())).toBe(1);
  });

  it('keeps a Markdown request immutable across response loss, newer typing and exact receipt retry', async () => {
    const writes: unknown[][] = [];
    let lose = false;
    class Client extends SqlJsClient {
      override async execute(sql: string, values: unknown[] = []) {
        if (sql.includes('INSERT INTO note_commit_envelopes')) writes.push(structuredClone(values));
        const result = await super.execute(sql, values);
        if (lose) { lose = false; throw new Error('commit response lost'); }
        return result;
      }
    }
    const store = createWorkspaceStore(new SqliteNoteRepository(new Client(db)), 60000);
    await store.getState().createNote();
    const id = store.getState().active!.id;
    store.getState().edit({ title: 'A', content: markdownContent(markdownSources[0]) });
    lose = true;
    expect(await store.getState().save()).toBe(false);
    expect((await repository.get(id)).revision).toBe(2);
    store.getState().edit({ title: 'B', content: markdownContent(markdownSources[1]) });
    expect(await store.getState().save()).toBe(true);
    expect(writes[2]).toEqual(writes[1]);
    expect(await repository.get(id)).toMatchObject({ revision: 3, content: markdownContent(markdownSources[1]) });
    expect(store.getState().session).toMatchObject({ localVersion: 2, committedVersion: 2, baseRevision: 3 });
    store.getState().dispose();
  });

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
    store.getState().edit({ title: 'copy A', content: richTextFixture('A') });
    lose = true;
    await store.getState().saveAsNew();
    store.getState().edit({ title: 'copy B', content: richTextFixture('B') });
    await store.getState().copyDocument(store.getState().copyTask!.request);
    expect(store.getState().copyTask?.note?.title).toBe('copy A（副本）');
    expect(store.getState().draft?.title).toBe('copy B');
    expect(store.getState().saveStatus).toBe('dirty');
    expect(await store.getState().save()).toBe(true);
    expect(await repository.list('', 'notes')).toHaveLength(2);
    expect((await repository.get(store.getState().active!.id)).title).toBe('copy B');
    store.getState().dispose();
  });

  it('backs up live and deleted notes, restores independent copies and never overwrites current content', async () => {
    const note = await repository.create({ title: 'original', content: { format: 'tiptap', schemaVersion: 1, document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文', marks: [{ type: 'bold' }] }] }] } } });
    const trash = await repository.create({ title: 'trash', content: richTextFixture('') });
    await repository.setDeleted(trash.id, true, 1);
    const backups = new BackupRepository(new SqlJsClient(db));
    const file = await backups.export();
    const payload = await decodeBackup(file);
    expect(payload.notes).toHaveLength(2);
    expect(payload.notes.find(row => row.id === note.id)?.document).toEqual((note.content.format === 'tiptap' ? note.content.document : null));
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
    expect(await repository.get(restored.id)).toMatchObject({ title: 'original', content: note.content, createdAt: note.createdAt });
    await expect(backups.restore(file.replace('original', 'tampered'), crypto.randomUUID())).rejects.toMatchObject({ kind: 'invalid' });
    expect(await repository.list('', 'notes')).toHaveLength(2);
  });

  it('rolls back a failed multi-note restoration and retries after a lost commit response', async () => {
    await repository.create({ title: 'one', content: richTextFixture('') });
    await repository.create({ title: 'two', content: richTextFixture('') });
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

  it('persists folder create/rename/move/unclassify and favorites independently of body receipts', async () => {
    const note = await repository.create({ title: 'Markdown', content: markdownContent('正文 🧩  \r\n') });
    const legacy = await repository.create({ title: '旧笔记', content: richTextFixture('富文本') });
    const folderId = crypto.randomUUID();
    await repository.createFolder(null, '  草稿  ', folderId);
    await repository.createFolder(null, '草稿', folderId); // same fixed create id retry
    await repository.renameFolder(folderId, null, '写作');
    const sql = new SqlJsClient(db);
    const before = await sql.select('SELECT * FROM notes');
    const versions = await sql.select('SELECT * FROM note_versions');
    const receipts = await sql.select('SELECT * FROM note_operations');
    await repository.organize(note.id, { folderId, favorite: true });
    await repository.organize(legacy.id, { folderId });
    await repository.organize(legacy.id, { favorite: true });
    await repository.organize(legacy.id, { folderId: null });
    expect(await repository.getOrganization(legacy.id)).toEqual({ folderId: null, favorite: true });
    await repository.organize(legacy.id, { favorite: false });
    expect(await sql.select('SELECT * FROM notes')).toEqual(before);
    expect(await sql.select('SELECT * FROM note_versions')).toEqual(versions);
    expect(await sql.select('SELECT * FROM note_operations')).toEqual(receipts);
    const SQL = await initSqlJs({ locateFile: () => wasmPath });
    const reopened = new SQL.Database(db.export());
    try {
      const repo = new SqliteNoteRepository(new SqlJsClient(reopened));
      expect(await repo.listFolders(null)).toEqual([{ id: folderId, name: '写作', projectId: null, parentId: null }]);
      expect(await repo.getOrganization(note.id)).toEqual({ folderId, favorite: true });
      expect((await repo.get(note.id)).content).toEqual(note.content);
    } finally { reopened.close(); }
  });

  it.each(['', '   ', 'a\nb', 'x'.repeat(201)])('rejects invalid folder names: %j', async name => {
    await expect(repository.createFolder(null, name)).rejects.toMatchObject({ kind: 'invalid' });
    expect(await repository.listFolders(null)).toEqual([]);
  });

  it('enforces sibling names, organization scope, favorite constraint and shared folder deletion rules', async () => {
    const sql = new SqlJsClient(db);
    const workspaceId = crypto.randomUUID(), projectId = crypto.randomUUID();
    db.run('INSERT INTO workspaces(id,name) VALUES(?,?)', [workspaceId, 'W']);
    db.run('INSERT INTO projects(id,workspace_id,name) VALUES(?,?,?)', [projectId, workspaceId, 'P']);
    const parent = crypto.randomUUID(), child = crypto.randomUUID(), other = crypto.randomUUID();
    await repository.createFolder(null, 'Folder', parent);
    await expect(repository.createFolder(null, 'folder')).rejects.toThrow('已存在');
    await repository.createFolder(projectId, 'Folder', other);
    const note = await repository.create({ title: '', content: markdownContent() });
    await expect(repository.organize(note.id, { folderId: other })).rejects.toThrow('项目');
    await expect(sql.execute('INSERT INTO note_organization(note_id,favorite) VALUES($1,2)', [note.id])).rejects.toThrow();
    await repository.organize(note.id, { folderId: parent });
    await expect(sql.execute('UPDATE notes SET project_id=$1 WHERE id=$2', [projectId, note.id])).rejects.toThrow('note_folder_scope');
    await expect(sql.execute('UPDATE folders SET project_id=$1 WHERE id=$2', [projectId, parent])).rejects.toThrow('note_folder_scope');
    db.run('INSERT INTO folders(id,parent_id,name) VALUES(?,?,?)', [child, parent, 'child']);
    await expect(repository.deleteFolder(parent, null)).rejects.toThrow('子文件夹或素材');
    await repository.deleteFolder(child, null);
    const assetId = crypto.randomUUID();
    db.run("INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,folder_id) VALUES(?, 'a','a','hash','text/plain','text',?)", [assetId, parent]);
    await expect(repository.deleteFolder(parent, null)).rejects.toThrow('子文件夹或素材');
    expect(await repository.getOrganization(note.id)).toMatchObject({ folderId: parent });
  });

  it('deleting a nonempty folder atomically unclassifies live and trash notes without losing favorites/history', async () => {
    const folderId = crypto.randomUUID();
    await repository.createFolder(null, '待删除', folderId);
    const live = await repository.create({ title: 'live', content: markdownContent('live') });
    const trash = await repository.create({ title: 'trash', content: richTextFixture('trash') });
    await repository.organize(live.id, { folderId, favorite: true });
    await repository.organize(trash.id, { folderId, favorite: true });
    await repository.setDeleted(trash.id, true, 1);
    const sql = new SqlJsClient(db), before = await sql.select('SELECT * FROM notes');
    const history = await sql.select('SELECT * FROM note_versions'), receipts = await sql.select('SELECT * FROM note_operations');
    await repository.deleteFolder(folderId, null);
    await repository.deleteFolder(folderId, null); // retry is idempotent
    for (const note of [live, trash]) expect(await repository.getOrganization(note.id)).toEqual({ folderId: null, favorite: true });
    expect(await sql.select('SELECT * FROM notes')).toEqual(before);
    expect(await sql.select('SELECT * FROM note_versions')).toEqual(history);
    expect(await sql.select('SELECT * FROM note_operations')).toEqual(receipts);
    await expect(repository.organize(live.id, { folderId })).rejects.toThrow('文件夹不可用');
    await repository.setDeleted(trash.id, false, 2);
    expect(await repository.getOrganization(trash.id)).toEqual({ folderId: null, favorite: true });
  });

  it('bounds SQL reads with deterministic tied timestamps, cursor edges and combined filters', async () => {
    const folderId = crypto.randomUUID();
    await repository.createFolder(null, '分页', folderId);
    const expected: string[] = [];
    for (let index = 0; index < 67; index++) {
      const note = await repository.create({ title: `中文 ${index}`, content: markdownContent('Emoji 🧩 %_\\') });
      db.run("UPDATE notes SET updated_at='2026-10-16T00:00:00.000Z' WHERE id=?", [note.id]);
      if (index % 2 === 0) { expected.push(note.id); await repository.organize(note.id, { folderId, favorite: true }); }
    }
    expected.sort();
    const client = new SqlJsClient(db), queries: { sql: string; size: number }[] = [];
    const bounded: SqlClient = { execute: client.execute.bind(client), select: async <T,>(sql: string, values?: unknown[]) => {
      const value = await client.select<T>(sql, values); queries.push({ sql, size: (value as unknown[]).length }); return value;
    } };
    const repo = new SqliteNoteRepository(bounded), filter = { query: '中文', view: 'notes' as const, projectId: null, folderId, favoritesOnly: true };
    let page = await repo.listPage(filter, null, 7);
    const ids = page.items.map(note => note.id);
    while (page.nextCursor) { page = await repo.listPage(filter, page.nextCursor, 7); ids.push(...page.items.map(note => note.id)); }
    expect(ids).toEqual(expected);
    expect(new Set(ids).size).toBe(expected.length);
    expect(queries.every(query => /LIMIT \$10/.test(query.sql) && query.size <= 8)).toBe(true);
    expect((await repo.listPage({ ...filter, folderId: null })).items).toEqual([]);
    expect((await repo.listPage({ ...filter, query: 'nothing' })).nextCursor).toBeNull();
    await expect(repo.listPage(filter, null, 101)).rejects.toThrow();
  });

  it.each(['中文', '🧩', '%_', '\\', "' OR 1=1 --", 'English', '   '])('searches literal saved content in the correct project: %j', async query => {
    const note = await repository.create({ title: '标题', content: markdownContent(`中文 🧩 %_\\ ' OR 1=1 -- English`) });
    const page = await repository.listPage({ query, view: 'notes', projectId: null });
    expect(page.items.map(row => row.id)).toEqual([note.id]);
    expect((await repository.listPage({ query, view: 'notes', projectId: crypto.randomUUID() })).items).toEqual([]);
    expect((await repository.listPage({ query, view: 'trash', projectId: null })).items).toEqual([]);
  });

  it('isolates unknown content and invalid summary fields while keeping normal rows and raw data', async () => {
    const good = await repository.create({ title: '正常', content: markdownContent('正常') });
    const bad = await repository.create({ title: '格式损坏', content: markdownContent('old') });
    const invalid = await repository.create({ title: '字段异常', content: markdownContent('old') });
    db.run('UPDATE notes SET content_json=? WHERE id=?', ['{"format":"future","schemaVersion":99}', bad.id]);
    db.run('UPDATE notes SET updated_at=? WHERE id=?', ['not a date', invalid.id]);
    const sql = new SqlJsClient(db), raw = await sql.select('SELECT * FROM notes');
    const page = await repository.listPage({ query: '', view: 'notes' });
    expect(page.items).toHaveLength(3);
    expect(page.items.find(row => row.id === good.id)).toMatchObject({ format: 'markdown' });
    expect(page.items.find(row => row.id === bad.id)).toMatchObject({ format: 'unknown', issue: expect.stringContaining('原始记录') });
    expect(page.items.find(row => row.id === invalid.id)).toMatchObject({ issue: expect.stringContaining('字段校验') });
    await expect(repository.get(bad.id)).rejects.toMatchObject({ kind: 'storage' });
    expect((await repository.get(good.id)).content).toEqual(good.content);
    expect(await sql.select('SELECT * FROM notes')).toEqual(raw);
    db.run('DROP TABLE note_organization');
    await expect(repository.listPage({ query: '', view: 'notes' })).rejects.toThrow();
  });

  it('rejects invalid document data before storing and refuses unsupported stored documents', async () => {
    const note = await repository.create({ title: '安全', content: richTextFixture('') });
    await expect(repository.save(note.id, { title: '坏数据', content: { format: 'tiptap', schemaVersion: 1, document: { type: 'doc', content: [{ type: 'script' }] } } }, note.revision))
      .rejects.toMatchObject({ kind: 'invalid' });
    expect((await repository.get(note.id)).title).toBe('安全');
    db.run('UPDATE notes SET content_json = ? WHERE id = ?', ['{"type":"unknown"}', note.id]);
    await expect(repository.get(note.id)).rejects.toMatchObject({ kind: 'storage' });
  });
});
