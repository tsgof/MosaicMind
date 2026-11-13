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






import { BackupRepository } from './backupRepository';

import { decodeBackup } from '../domain/backup';


import { SqliteNoteRepository } from './sqliteNoteRepository';

import { createWorkspaceStore } from '../state/workspace';

import { damagedContents,legacyRichDocument,markdownSources } from '../test/fixtures/noteFidelity';

import { markdownContent,richTextContent } from '../domain/noteContent';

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
});
