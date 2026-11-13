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








import { SqliteNoteRepository } from './sqliteNoteRepository';

import { createWorkspaceStore } from '../state/workspace';

import { legacyRichDocument } from '../test/fixtures/noteFidelity';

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
});
