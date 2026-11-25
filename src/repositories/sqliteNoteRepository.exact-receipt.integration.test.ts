import initSqlJs, { type Database } from 'sql.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { SqlJsClient, wasmPath } from './sqliteNoteRepository.fixtures';
import { SqliteNoteRepository } from './sqliteNoteRepository';

const migrations = import.meta.glob<string>('../../src-tauri/migrations/*.sql', {
  query: '?raw', import: 'default', eager: true,
});

describe('exact note receipts', () => {
  let db: Database, sql: SqlJsClient, repository: SqliteNoteRepository;

  beforeEach(async () => {
    const sqlite = await initSqlJs({ locateFile: () => wasmPath });
    db = new sqlite.Database();
    for (const path of Object.keys(migrations).sort()) db.run(migrations[path]!);
    sql = new SqlJsClient(db);
    repository = new SqliteNoteRepository(sql);
  });

  afterEach(() => db.close());

  it('reports no receipt for an uncommitted ID and returns the original revision after later edits', async () => {
    const id = crypto.randomUUID();
    const draft = { projectId: null, title: 'Fixed', content: markdownContent('first 🧩\r\n') };
    const inspect = () => repository.inspectNoteReceipt(id, () => ({ kind: 'create', id, draft }));
    expect(await inspect()).toBeNull();
    await repository.create(draft, id);
    await repository.save(id, { ...draft, title: 'Later' }, 1);
    expect(await inspect()).toEqual({ noteId: id, revision: 1 });
    expect((await repository.get(id)).revision).toBe(2);
  });

  it('rejects a receipt when its stored request no longer matches the fixed request', async () => {
    const draft = { title: 'Fixed', content: markdownContent('original') };
    const { id } = await repository.create(draft);
    await sql.execute("UPDATE note_operations SET request_json=json_set(request_json,'$.title','different') WHERE operation_id=$1", [id]);
    await expect(repository.inspectNoteReceipt(id, () => ({ kind: 'create', id, draft }))).rejects.toMatchObject({ kind: 'invalid' });
    expect((await repository.get(id)).title).toBe('Fixed');
  });

  it('rejects malformed resource IDs in a stored copy receipt', async () => {
    const origin = await repository.create({ title: 'Origin', content: markdownContent('original') });
    const operationId = crypto.randomUUID();
    const request = { operationId, originId: origin.id, originCreatedAt: origin.createdAt, originRevision: origin.revision,
      projectId: null, folderId: null, draft: { title: 'Copy', content: origin.content }, conversion: false };
    const copy = await repository.copyDocument(request, []);
    const inspect = () => repository.inspectNoteReceipt(operationId, () => ({ kind: 'copy', request }));
    expect(await inspect()).toEqual({ noteId: copy.id, revision: copy.revision });
    await sql.execute("UPDATE note_operations SET request_json=json_set(request_json,'$.resources',json_array('invalid')) WHERE operation_id=$1", [operationId]);
    await expect(inspect()).rejects.toThrow();
    expect((await repository.get(copy.id)).revision).toBe(1);
  });
});
