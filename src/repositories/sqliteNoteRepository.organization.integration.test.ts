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









import { SqliteNoteRepository,type SqlClient } from './sqliteNoteRepository';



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


  it('looks up the exact ID and current folder without using the browse cursor or crossing project scopes', async () => {
    const a = await repository.create({ title: '同名', content: markdownContent('甲') });
    const b = await repository.create({ title: '同名', content: markdownContent('乙') });
    const folderId = crypto.randomUUID();
    await repository.createFolder(null, '新位置', folderId);
    await repository.organize(b.id, { folderId });
    const filter = { query: '', view: 'notes' as const, noteId: b.id };
    await expect(repository.listPage(filter)).rejects.toThrow('项目范围');
    expect((await repository.listPage({ ...filter, projectId: null })).items).toMatchObject([{ id: b.id, folderId }]);
    expect((await repository.listPage({ ...filter, projectId: crypto.randomUUID() })).items).toEqual([]);
    await repository.setDeleted(b.id, true, b.revision);
    expect((await repository.listPage({ ...filter, projectId: null })).items).toEqual([]);
    expect((await repository.listPage({ ...filter, view: 'trash', projectId: null })).items.map(row => row.id)).toEqual([b.id]);
    expect((await repository.listPage({ ...filter, projectId: null, noteId: a.id })).items.map(row => row.id)).toEqual([a.id]);
  });

  it('reports actual match evidence without presenting the opening excerpt for a deep hit', async () => {
    const title = await repository.create({ title: 'Needle 线索', content: markdownContent('没有匹配的开头') });
    const near = await repository.create({ title: '同名访谈', content: markdownContent('记录 NEEDLE 线索。') });
    const deep = await repository.create({ title: near.title, content: markdownContent(`${'无关开头。'.repeat(30)}\n\nNeedle 线索`) });
    const filter = { query: ' needle 线索 ', view: 'notes' as const, projectId: null };
    const items = new Map((await repository.listPage(filter)).items.map(note => [note.id, note.searchMatch]));
    expect(items).toEqual(new Map([
      [title.id, { kind: 'title' }],
      [near.id, { kind: 'body', preview: '记录 NEEDLE 线索。' }],
      [deep.id, { kind: 'body' }],
    ]));
    expect((await repository.listPage({ ...filter, query: '  ' })).items.every(note => !note.searchMatch)).toBe(true);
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
