import markdownOpenMigration from '../../src-tauri/migrations/0023_markdown_open_origin.sql?raw';
import { LegacySqlJsClient,SqlJsClient,wasmPath } from './sqliteNoteRepository.fixtures';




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





import { createMarkdownImport,decodeMarkdownBytes,type MarkdownFilePort } from '../services/markdownImport';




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
    db.run(markdownOpenMigration);
    repository = new SqliteNoteRepository(new SqlJsClient(db));
  });

  afterEach(() => db.close());

  it('keeps the Windows-open copy marker durable and atomic with the original import receipt', async () => {
    const target = { projectId: null, folderId: null, source: 'windows_open' as const };
    const draft = { title: '合成工作区副本', content: markdownContent('外部原文  \n') };
    const operationId = crypto.randomUUID();
    const note = await repository.create(draft, operationId, target);
    await expect(repository.inspectImport(draft, operationId, target)).resolves.toEqual(note);
    await expect(repository.create(draft, operationId, target)).resolves.toEqual(note);
    await expect(repository.create(draft, operationId, { projectId: null, folderId: null })).rejects.toThrow();
    await expect(repository.documentOrigin(note.id)).resolves.toEqual({ kind: 'windows_open' });
    const regular = await repository.create(draft, crypto.randomUUID(), { projectId: null, folderId: null });
    await expect(repository.documentOrigin(regular.id)).resolves.toBeNull();
    await expect(repository.create(draft, crypto.randomUUID(), { ...target, folderId: crypto.randomUUID() })).rejects.toThrow();
    expect(await new SqlJsClient(db).select('SELECT note_id FROM markdown_open_origins')).toEqual([{ note_id: note.id }]);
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
});
