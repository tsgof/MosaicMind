import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { createRequire } from 'node:module';
import { SqliteNoteRepository, type SqlClient } from '../repositories/sqliteNoteRepository';
import { createWorkspaceStore } from '../state/workspace';
import { createApplicationService, type Grant } from './service';
import { createMcpSession } from './mcp';
import { markdownContent, richTextContent } from '../domain/noteContent';
import { framedHash } from '../services/historyHash';
import { requests } from './contracts';
import type { OperationRecord } from './operationRepository';
import { MemoryDrafts } from '../test/memoryDrafts';
import { attachMarkdownEditor } from './editorPort';
import { analyzeMarkdown } from '../services/markdownPipeline';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (r: { source: string; noteId: string; localVersion: number }) => ({ ...r, analysis: analyzeMarkdown(r.source) }), dispose() {},
}) }));
const migrations = import.meta.glob('../../src-tauri/migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const wasm = createRequire(import.meta.url).resolve('sql.js/dist/sql-wasm.wasm');
class Client implements SqlClient {
  constructor(readonly db: Database) {}
  async select<T>(sql: string, values: unknown[] = []): Promise<T> {
    const s = this.db.prepare(sql);
    try { s.bind(values as (string | number | null)[]); const rows = []; while (s.step()) rows.push(s.getAsObject()); return rows as T; }
    finally { s.free(); }
  }
  async execute(sql: string, values: unknown[] = []) { this.db.run(sql, values as (string | number | null)[]); return { rowsAffected: this.db.getRowsModified() }; }
}
describe('durable application operations on the real migrated database', () => {
  let db: Database, repo: SqliteNoteRepository;
  const dispose: (() => void)[] = [];
  const principalId = crypto.randomUUID();
  const grant = (): Grant => ({ principalId, clientId: crypto.randomUUID(), generation: crypto.randomUUID(), projectId: null, objects: 'all', actions: ['read', 'draft_read', 'create', 'navigate', 'edit', 'save'] });
  const connect = (repository = repo, port?: MemoryDrafts) => {
    const workspace = createWorkspaceStore(repository, 60000, undefined, undefined, undefined, port ? { port } : undefined);
    dispose.push(() => workspace.getState().dispose());
    let g: Grant | null = grant();
    return { workspace, service: createApplicationService(repository, workspace, () => g), setGrant: (v: Grant | null) => { g = v; } };
  };
  beforeEach(async () => {
    const SQL = await initSqlJs({ locateFile: () => wasm }); db = new SQL.Database();
    for (const [, sql] of Object.entries(migrations).sort(([a], [b]) => a.localeCompare(b))) db.run(sql as string);
    repo = new SqliteNoteRepository(new Client(db));
  });
  afterEach(() => { dispose.splice(0).forEach(f => f()); db.close(); });
  it('retries an unsubmitted fixed save after ledger schema roundtrip with an explicit projectId', async () => {
    const c = connect(repo, new MemoryDrafts());
    const note = await repo.create({ projectId: null, title: 'original', content: markdownContent('old') });
    await c.workspace.getState().openNote(note.id);
    c.workspace.getState().edit({ projectId: null, title: 'fixed', content: markdownContent('new 🧩\r\né  \r\n') });
    const session = c.workspace.getState().session!;
    const a = { projectId: null, noteId: note.id, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: 1, operationId: crypto.randomUUID() };
    const save = vi.spyOn(repo, 'save').mockRejectedValueOnce(Error('synthetic precommit rejection'));
    expect((await c.service.run('notes_save', a)).state).toBe('unknown');
    expect((await repo.get(note.id)).revision).toBe(1);
    c.setGrant(null);
    expect(await c.workspace.getState().save(true)).toBe(false);
    const renewed = grant(), next = createApplicationService(repo, c.workspace, () => renewed);
    const result = await next.run('operations_retry', { projectId: null, operationId: a.operationId });
    expect(result.state).toBe('committed');
    expect(result.revision).toBe(2);
    expect(save.mock.calls[1]?.[3]).toBe(a.operationId);
    expect((await repo.get(note.id)).content).toEqual(markdownContent('new 🧩\r\né  \r\n'));
    expect(await next.run('operations_retry', { projectId: null, operationId: a.operationId })).toEqual(result);
  });
  it('reopens persistent original results, rejects mismatches and does not inherit a principal from a client label', async () => {
    const a = { projectId: null, operationId: crypto.randomUUID(), title: 'synthetic', source: 'A🧩\r\né  \r\n```unknown\r\nx\r\n```\r\n' };
    const first = await connect().service.run('notes_create', a);
    const SQL = await initSqlJs({ locateFile: () => wasm }), reopened = new SQL.Database(db.export());
    try {
      const r = new SqliteNoteRepository(new Client(reopened)), c = connect(r);
      c.setGrant(null); expect((await c.service.run('operations_get', a)).error?.code).toBe('permission_denied');
      c.setGrant({ ...grant(), principalId: crypto.randomUUID() });
      expect((await c.service.run('notes_create', a)).error?.code).toBe('not_visible');
      c.setGrant(grant());
      expect(await c.service.run('notes_create', a)).toEqual(first);
      expect(await c.service.run('operations_get', { projectId: null, operationId: a.operationId })).toEqual(first);
      expect((await c.service.run('notes_create', { ...a, source: 'changed' })).error?.code).toBe('operation_mismatch');
      expect((await r.get(a.operationId)).content).toEqual(markdownContent(a.source));
      expect((await r.operations.get(a.operationId))?.recovery).toBeNull();
    } finally { reopened.close(); }
  });
  it('resolves a crash after domain save but before ledger acknowledgement using the original receipt', async () => {
    const c = connect(), note = await repo.create({ title: 'original', content: markdownContent('old') });
    await c.workspace.getState().openNote(note.id); c.workspace.getState().edit({ title: 'fixed', content: markdownContent('new') });
    const s = c.workspace.getState().session!, a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: s.localVersion, expectedRevision: 1, operationId: crypto.randomUUID() };
    const put = repo.operations.put.bind(repo.operations);
    vi.spyOn(repo.operations, 'put').mockImplementation(async r => { if (r.result?.state === 'committed') throw Error('lost ledger ack'); await put(r); });
    expect((await c.service.run('notes_save', a)).state).toBe('unknown');
    vi.restoreAllMocks();
    const next = connect(), result = await next.service.run('operations_get', { projectId: null, operationId: a.operationId });
    expect(result.state).toBe('committed'); expect(result.revision).toBe(2); expect((await repo.get(note.id)).revision).toBe(2);
    expect((await repo.operations.get(a.operationId))?.recovery).toBeNull();
  });
  it('resumes an unsubmitted fixed save after restart through the existing private journal', async () => {
    const port = new MemoryDrafts(), c = connect(repo, port), note = await repo.create({ title: 'original', content: markdownContent('old') });
    await c.workspace.getState().openNote(note.id); c.workspace.getState().edit({ title: 'fixed', content: markdownContent('new') });
    const s = c.workspace.getState().session!, a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: s.localVersion, expectedRevision: 1, operationId: crypto.randomUUID() };
    vi.spyOn(c.workspace.getState(), 'saveExternal').mockResolvedValueOnce(false);
    expect((await c.service.run('notes_save', a)).state).toBe('unknown');
    c.workspace.getState().dispose();
    const next = connect(repo, port);
    expect((await next.service.run('operations_retry', { projectId: null, operationId: a.operationId })).state).toBe('committed');
    expect((await repo.get(note.id)).title).toBe('fixed'); expect((await repo.get(note.id)).revision).toBe(2);
  });
  it('requires fresh trusted confirmation after reconnect and rejects model-provided approval', async () => {
    const c = connect(), note = await repo.create({ title: 'legacy', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'legacy text' }] }] }) });
    await c.workspace.getState().openNote(note.id);
    const s = c.workspace.getState().session!, a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID() };
    expect((await c.service.run('notes_markdown_copy', a)).state).toBe('awaiting_user'); c.setGrant(null);
    const next = connect(); await next.workspace.getState().openNote(note.id);
    expect(await next.service.confirm(a.operationId, true)).toBeNull();
    expect((await next.service.run('operations_get', { projectId: null, operationId: a.operationId })).state).toBe('awaiting_user');
    expect(next.service.pendingConfirmations()).toHaveLength(1);
    expect((await next.service.run('notes_markdown_copy', { ...a, confirmed: true })).error?.code).toBe('invalid_arguments');
    expect((await next.service.confirm(a.operationId, true))?.state).toBe('committed');
    expect((await repo.get(note.id)).revision).toBe(1); expect((await repo.get(a.operationId)).content.format).toBe('markdown');
  });
  it('invalidates a durable confirmation when rich formatting changes even if the converted Markdown stays identical', async () => {
    const c = connect(), document = { type: 'doc' as const, content: [{ type: 'paragraph', attrs: { textAlign: 'left' }, content: [{ type: 'text', text: 'same text' }] }] };
    const note = await repo.create({ title: 'legacy', content: richTextContent(document) });
    await c.workspace.getState().openNote(note.id);
    const a = { projectId: null, noteId: note.id, sessionId: c.workspace.getState().session!.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID() };
    expect((await c.service.run('notes_markdown_copy', a)).state).toBe('awaiting_user');
    const before = c.workspace.getState().captureCopy(true)!.draft;
    c.workspace.getState().edit({ projectId: null, title: note.title, content: richTextContent({ ...document, content: [{ ...document.content[0]!, attrs: { textAlign: 'right' } }] }) });
    expect(c.workspace.getState().captureCopy(true)!.draft).toEqual(before);
    const next = createApplicationService(repo, c.workspace, grant);
    expect((await next.run('operations_get', { projectId: null, operationId: a.operationId })).state).toBe('conflict');
    expect(next.pendingConfirmations()).toHaveLength(0);
    expect(await repo.find(a.operationId)).toBeNull();
    expect((await repo.operations.get(a.operationId))?.recovery).toBeNull();
  });
  it('hides original receipts and pagination when the target is moved to another project', async () => {
    const c = connect(), a = { projectId: null, operationId: crypto.randomUUID(), title: 'synthetic', source: '' };
    expect((await c.service.run('notes_create', a)).state).toBe('committed');
    const workspaceId = crypto.randomUUID(), projectId = crypto.randomUUID();
    db.run('INSERT INTO workspaces(id,name) VALUES(?,?)', [workspaceId, 'synthetic']);
    db.run('INSERT INTO projects(id,workspace_id,name) VALUES(?,?,?)', [projectId, workspaceId, 'synthetic']);
    db.run('UPDATE notes SET project_id=? WHERE id=?', [projectId, a.operationId]);
    expect((await c.service.run('operations_get', { projectId: null, operationId: a.operationId })).error?.code).toBe('not_visible');
    expect((await c.service.run('notes_create', a)).error?.code).toBe('not_visible');
    const list = await c.service.run('operations_list', { projectId: null });
    expect(list.data.operations).toEqual([]); expect(list.data.nextOperation).toBeNull();
  });
  it('refuses new writes during protected close but preserves the durable identity for original retry', async () => {
    const c = connect(), a = { projectId: null, operationId: crypto.randomUUID(), title: 'synthetic', source: '' };
    c.workspace.setState({ closing: true });
    expect((await c.service.run('notes_create', a)).error?.code).toBe('app_unavailable');
    expect(await repo.find(a.operationId)).toBeNull();
    expect((await repo.operations.get(a.operationId))?.phase).toBe('queued');
    c.workspace.setState({ closing: false });
    expect((await c.service.run('operations_retry', { projectId: null, operationId: a.operationId })).state).toBe('committed');
  });
  it('does not rebind a durable confirmation to another document with identical title and content', async () => {
    const c = connect(), content = richTextContent({ type: 'doc', content: [{ type: 'paragraph' }] });
    const origin = await repo.create({ title: 'same', content }), other = await repo.create({ title: 'same', content });
    await c.workspace.getState().openNote(origin.id);
    const a = { projectId: null, noteId: origin.id, sessionId: c.workspace.getState().session!.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID() };
    expect((await c.service.run('notes_markdown_copy', a)).state).toBe('awaiting_user');
    await c.workspace.getState().openNote(other.id);
    const renewed = grant(), next = createApplicationService(repo, c.workspace, () => renewed);
    await next.run('operations_get', { projectId: null, operationId: a.operationId });
    expect(next.pendingConfirmations()).toHaveLength(0);
    expect(await next.confirm(a.operationId, true)).toBeNull();
    expect(await repo.find(a.operationId)).toBeNull();
    await c.workspace.getState().openNote(origin.id);
    await next.run('operations_get', { projectId: null, operationId: a.operationId });
    expect(next.pendingConfirmations()).toHaveLength(1);
  });
  it('does not submit newer UI input while the fixed save intent is being persisted', async () => {
    const c = connect(), note = await repo.create({ title: 'original', content: markdownContent('old') });
    await c.workspace.getState().openNote(note.id); c.workspace.getState().edit({ title: 'fixed', content: markdownContent('new') });
    const s = c.workspace.getState().session!, a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: 1, expectedRevision: 1, operationId: crypto.randomUUID() };
    const put = repo.operations.put.bind(repo.operations); let changed = false;
    vi.spyOn(repo.operations, 'put').mockImplementation(async r => { await put(r); if (r.recovery?.save && !changed) { changed = true; c.workspace.getState().edit({ title: 'later', content: markdownContent('later input') }); } });
    expect((await c.service.run('notes_save', a)).state).toBe('unknown');
    expect((await repo.get(note.id)).revision).toBe(1); expect(c.workspace.getState().draft?.title).toBe('later');
  });
  it('processes protocol cancellation while a query is in flight and cancels a queued creation without writing', async () => {
    const c = connect(), mcp = createMcpSession(c.service);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>(r => { release = r; }), started = new Promise<void>(r => { entered = r; });
    vi.spyOn(repo, 'listPage').mockImplementationOnce(async () => { entered(); await gate; return { items: [], nextCursor: null }; });
    const read = mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'notes_list', arguments: { projectId: null } } }); await started;
    const a = { projectId: null, operationId: crypto.randomUUID(), title: 'cancel me', source: '' };
    const create = mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'notes_create', arguments: a } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 2 } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 3, reason: 'test' } }); release();
    expect(await read).toMatchObject({ result: { structuredContent: { state: 'cancelled' } } });
    expect(await create).toMatchObject({ result: { structuredContent: { state: 'cancelled' } } });
    expect(await repo.find(a.operationId)).toBeNull();
    expect((await connect().service.run('operations_get', { projectId: null, operationId: a.operationId })).state).toBe('cancelled');
  });
  it('never reports rollback when cancellation arrives after the domain commit point', async () => {
    const c = connect(), abort = new AbortController(), original = repo.create.bind(repo);
    vi.spyOn(repo, 'create').mockImplementationOnce(async (...args) => { const note = await original(...args); abort.abort(); return note; });
    const a = { projectId: null, operationId: crypto.randomUUID(), title: 'committed', source: '' };
    expect((await c.service.run('notes_create', a, abort.signal)).state).toBe('committed');
    expect((await c.service.run('operations_cancel', { projectId: null, operationId: a.operationId })).state).toBe('committed');
    expect((await repo.get(a.operationId)).revision).toBe(1);
  });
  it('enforces immutable identity, persistent count and recovery byte budgets in SQL without eviction', async () => {
    const sample = (): OperationRecord => ({ operationId: crypto.randomUUID(), principalId, projectId: null, noteId: null, command: 'notes_create', fingerprint: 'a'.repeat(64), result: null, phase: 'queued', recovery: null });
    const record = sample(); await repo.operations.claim(record);
    await expect(repo.operations.put({ ...record, principalId: crypto.randomUUID() })).rejects.toThrow('application_identity_immutable');
    await expect(repo.operations.put({ ...record, correlationId: crypto.randomUUID() })).rejects.toThrow('application_identity_immutable');
    await expect(new Client(db).execute('DELETE FROM application_operations')).rejects.toThrow('application_identity_protected');
    const large = { ...sample(), recovery: { command: 'notes_create' as const, args: 'x'.repeat(8388608) } };
    await expect(repo.operations.claim(large)).rejects.toThrow('application_recovery_budget');
    expect(await repo.operations.get(large.operationId)).toBeNull();
    // Bulk synthetic setup still executes the real admission/capacity triggers for every row.
    const identities = Array.from({ length: 4095 }, () => ({ ...sample(), recovery: undefined }));
    await new Client(db).execute("INSERT INTO application_operations(operation_id,metadata,recovery) SELECT json_extract(value,'$.operationId'),value,NULL FROM json_each($1)", [JSON.stringify(identities)]);
    await expect(repo.operations.claim(sample())).rejects.toThrow('application_identity_budget');
    expect(await repo.operations.get(record.operationId)).toEqual(record);
    const terminal: OperationRecord = { ...record, phase: 'settled', result: { version: 1, correlationId: crypto.randomUUID(), operationId: record.operationId, state: 'cancelled', noteId: null, sessionId: null, localVersion: null, revision: null, data: {}, error: null } };
    await repo.operations.put(terminal); await repo.operations.claim(sample());
    expect(await repo.operations.capacity()).toMatchObject({ active: 4096, archived: 1 });
    expect(await repo.operations.get(record.operationId)).toEqual(terminal);
    await expect(repo.operations.put({ ...terminal, phase: 'queued' })).rejects.toThrow('application_archive_protected');
    expect(await repo.operations.claim({ ...terminal, fingerprint: 'b'.repeat(64) })).toEqual(terminal);

  });
  it('bounds lossless maintenance, resumes after a physical reopen and exposes the same capacity through UI service and MCP', async () => {
    const c = connect();
    const results = [];
    for (let i = 0; i < 55; i++) results.push(await c.service.run('notes_create', { projectId: null, operationId: crypto.randomUUID(), title: 'synthetic', source: '' }));
    const pending: OperationRecord = { operationId: crypto.randomUUID(), principalId, projectId: null, noteId: null, command: 'notes_create', fingerprint: 'c'.repeat(64), phase: 'running', result: null, recovery: { command: 'notes_create', args: { fixed: true } } };
    await repo.operations.claim(pending);
    const before = await repo.operations.capacity();
    const first = await c.service.run('operations_maintain', { projectId: null });
    expect(first.data.maintained).toBe(50); expect(first.data.capacity).toMatchObject({ active: 6, archived: 50, recoveryCount: 1 });
    const packed = db.exec('SELECT count(*) FROM application_operations WHERE result_pack IS NOT NULL')[0]?.values[0]?.[0];
    expect(packed).toBe(50);
    const capacity = await repo.operations.capacity();
    expect(capacity.metadataBytes).toBeLessThan(before.metadataBytes);
    expect(capacity.metadataBytes).toBe(db.exec('SELECT sum(length(CAST(metadata AS BLOB))+coalesce(length(CAST(result_pack AS BLOB)),0)) FROM application_operations')[0]?.values[0]?.[0]);
    const page = await repo.operations.list(principalId, null, null);
    for (const record of page) if (record.result) expect(record.result).toEqual(results.find(r => r.operationId === record.operationId));
    await expect(new Client(db).execute("UPDATE application_operations SET result_pack='invalid' WHERE result_pack IS NOT NULL")).rejects.toThrow('application_archive_protected');
    const SQL = await initSqlJs({ locateFile: () => wasm }), reopened = new SQL.Database(db.export());
    try {
      const r = new SqliteNoteRepository(new Client(reopened));
      expect(await r.operations.maintain(principalId, null)).toBe(5); expect(await r.operations.maintain(principalId, null)).toBe(0);
      for (const result of results) expect((await r.operations.get(result.operationId!))?.result).toEqual(result);
      expect(await r.operations.get(pending.operationId)).toEqual(pending);
      expect(await r.operations.capacity()).toMatchObject({ active: 1, archived: 55, recoveryCount: 1 });
    } finally { reopened.close(); }
    const mcp = createMcpSession(c.service);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'operations_capacity', arguments: { projectId: null } } })).toMatchObject({ result: { structuredContent: { data: { capacity: await repo.operations.capacity() } } } });
    c.setGrant({ ...grant(), actions: ['read'] }); expect((await c.service.run('operations_maintain', { projectId: null })).error?.code).toBe('permission_denied');
  });
  it('resumes a partially completed maintenance batch without losing original results', async () => {
    const c = connect(), results = [];
    const inputs = Array.from({ length: 3 }, () => ({ projectId: null, operationId: crypto.randomUUID(), title: 'synthetic', source: '' }));
    for (const input of inputs) results.push(await c.service.run('notes_create', input));
    const execute = Client.prototype.execute;
    let updates = 0;
    const fault = vi.spyOn(Client.prototype, 'execute').mockImplementation(async function (this: Client, sql, values) {
      if (sql.includes('SET archived=1') && ++updates === 2) throw Error('synthetic maintenance interruption');
      return execute.call(this, sql, values);
    });
    try { await expect(repo.operations.maintain(principalId, null)).rejects.toThrow('synthetic maintenance interruption'); }
    finally { fault.mockRestore(); }
    expect(await repo.operations.capacity()).toMatchObject({ active: 2, archived: 1 });
    expect(await repo.operations.maintain(principalId, null)).toBe(2);
    expect(await repo.operations.maintain(principalId, null)).toBe(0);
    for (const result of results) expect((await repo.operations.get(result.operationId!))?.result).toEqual(result);
    const create = vi.spyOn(repo, 'create');
    for (const [index, input] of inputs.entries()) {
      expect(await c.service.run('notes_create', input)).toEqual(results[index]);
      expect(await c.service.run('operations_retry', { projectId: null, operationId: input.operationId })).toEqual(results[index]);
    }
    expect(create).not.toHaveBeenCalled();
  });
  it('upgrades an actual v19 schema without changing old identities or queued recovery input', async () => {
    const SQL = await initSqlJs({ locateFile: () => wasm }), old = new SQL.Database();
    try {
      const sorted = Object.entries(migrations).sort(([a], [b]) => a.localeCompare(b));
      for (const [path, sql] of sorted) if (!path.includes('0020_')) old.run(sql as string);
      const args = requests.notes_create.parse({ projectId: null, operationId: crypto.randomUUID(), title: 'fixed', source: 'immutable' });
      const record: OperationRecord = { operationId: args.operationId, principalId, correlationId: crypto.randomUUID(), projectId: null, noteId: args.operationId, command: 'notes_create', fingerprint: framedHash('mosaicmind.application.operation.v1', JSON.stringify({ name: 'notes_create', args })), phase: 'queued', result: null, recovery: { command: 'notes_create', args } };
      const { recovery, ...metadata } = record;
      old.run('INSERT INTO application_operations VALUES(?,?,?)', [record.operationId, JSON.stringify(metadata), JSON.stringify(recovery)]);
      const before = old.exec('SELECT metadata,recovery FROM application_operations');
      old.run(sorted.find(([path]) => path.includes('0020_'))![1] as string);
      expect(old.exec('SELECT metadata,recovery FROM application_operations')).toEqual(before);
      const r = new SqliteNoteRepository(new Client(old)); expect(await r.operations.get(record.operationId)).toEqual(record);
      expect(await r.operations.capacity()).toMatchObject({ active: 1, archived: 0, recoveryCount: 1 });
      expect(await r.operations.maintain(principalId, null)).toBe(0);
      const next = connect(r), recovered = await next.service.run('operations_retry', { projectId: null, operationId: args.operationId });
      expect(recovered.state).toBe('committed'); expect(recovered.revision).toBe(1);
      expect(await next.service.run('operations_retry', { projectId: null, operationId: args.operationId })).toEqual(recovered);
      expect((await r.get(args.operationId)).content).toEqual(markdownContent(args.source));

    } finally { old.close(); }
  });
  it('shows trusted principal metadata only to the currently authorized principal', async () => {
    const c = connect(); await repo.operations.rememberPrincipal(principalId, '合成客户端名称');
    const result = await c.service.run('scope_get', {});
    expect(result.data.scope?.profile).toMatchObject({ label: '合成客户端名称', createdAt: expect.any(String), lastUsedAt: expect.any(String) });
    c.setGrant({ ...grant(), principalId: crypto.randomUUID() });
    expect((await c.service.run('scope_get', {})).data.scope?.profile).toBeUndefined();
    c.setGrant(null); expect((await c.service.run('scope_get', {})).data).toEqual({});
  });
  it('does not leak invisible task IDs through pagination after object authorization narrows', async () => {
    const c = connect(); let permitted = '';
    for (let i = 0; i < 55; i++) {
      const a = { projectId: null, operationId: crypto.randomUUID(), title: 'synthetic ' + i, source: '' };
      expect((await c.service.run('notes_create', a)).state).toBe('committed');
      if (!i) permitted = a.operationId;
    }
    c.setGrant({ ...grant(), objects: [permitted] });
    const page = await c.service.run('operations_list', { projectId: null });
    expect(page.data.operations?.map(r => r.operationId)).toEqual([permitted]); expect(page.data.nextOperation).toBeNull();
    expect((await c.service.run('scope_get', {})).data.scope?.objects).toEqual([permitted]);
  });
  it('does not let a read-only reauthorization cancel an original pending task', async () => {
    const c = connect(), note = await repo.create({ title: 'legacy', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph' }] }) });
    await c.workspace.getState().openNote(note.id);
    const a = { projectId: null, noteId: note.id, sessionId: c.workspace.getState().session!.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID() };
    expect((await c.service.run('notes_markdown_copy', a)).state).toBe('awaiting_user');
    c.setGrant({ ...grant(), actions: ['read'] });
    expect((await c.service.run('operations_cancel', { projectId: null, operationId: a.operationId })).error?.code).toBe('permission_denied');
    expect((await c.service.cancel(null, a.operationId)).error?.code).toBe('permission_denied');
    expect((await repo.operations.get(a.operationId))?.phase).toBe('awaiting_user');
    expect((await repo.operations.get(a.operationId))?.recovery).not.toBeNull();
  });
  it('serializes cancellation against trusted approval without resurrecting a cancelled copy', async () => {
    const c = connect(), note = await repo.create({ title: 'legacy', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph' }] }) });
    await c.workspace.getState().openNote(note.id);
    const s = c.workspace.getState().session!, a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID() };
    await c.service.run('notes_markdown_copy', a);
    const cancelled = c.service.run('operations_cancel', { projectId: null, operationId: a.operationId });
    const approval = c.service.confirm(a.operationId, true);
    expect((await cancelled).state).toBe('cancelled'); expect((await approval)?.state).toBe('cancelled');
    expect(await repo.find(a.operationId)).toBeNull();
    expect((await c.service.run('operations_get', { projectId: null, operationId: a.operationId })).state).toBe('cancelled');
  });
  it('expires a durable confirmation on reconnect and releases recovery input without releasing identity', async () => {
    const c = connect(), note = await repo.create({ title: 'legacy', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph' }] }) });
    await c.workspace.getState().openNote(note.id);
    const a = { projectId: null, noteId: note.id, sessionId: c.workspace.getState().session!.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID() };
    await c.service.run('notes_markdown_copy', a);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 300001);
    try {
      const next = connect(); await next.workspace.getState().openNote(note.id);
      expect((await next.service.run('operations_get', { projectId: null, operationId: a.operationId })).state).toBe('conflict');
      expect(next.service.pendingConfirmations()).toHaveLength(0);
      expect((await repo.operations.get(a.operationId))?.recovery).toBeNull();
    } finally { clock.mockRestore(); }
  });
  it('never replays an editor patch whose acknowledgement was lost across service recreation', async () => {
    const c = connect(), note = await repo.create({ title: 'original', content: markdownContent('A') });
    await c.workspace.getState().openNote(note.id);
    const s = c.workspace.getState().session!, patch = vi.fn(() => { c.workspace.getState().edit({ title: 'original', content: markdownContent('B') }); return true; });
    dispose.push(attachMarkdownEditor(c.workspace, { patch }));
    const put = repo.operations.put.bind(repo.operations);
    vi.spyOn(repo.operations, 'put').mockImplementation(async r => { if (r.result?.state === 'draft_applied') throw Error('lost acknowledgement'); await put(r); });
    const a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: 0, expectedRevision: 1, operationId: crypto.randomUUID(), patches: [{ from: 0, to: 1, expected: 'A', insert: 'B' }] };
    expect((await c.service.run('notes_patch', a)).state).toBe('unknown'); vi.restoreAllMocks();
    const next = createApplicationService(repo, c.workspace, grant);
    expect((await next.run('notes_patch', a)).state).toBe('unknown');
    expect((await next.run('notes_patch', a)).state).toBe('unknown'); expect(patch).toHaveBeenCalledTimes(1);
    expect((await repo.operations.get(a.operationId))?.phase).toBe('running');
  });
  it('durably admits queued work and observes tasks and saved content without waiting for another commit', async () => {
    const c = connect(), original = repo.create.bind(repo);
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>(r => { release = r; }), started = new Promise<void>(r => { entered = r; });
    vi.spyOn(repo, 'create').mockImplementationOnce(async (...args) => { const n = await original(...args); entered(); await gate; return n; });
    const a = { projectId: null, operationId: crypto.randomUUID(), title: 'first', source: 'visible while committing' };
    const first = c.service.run('notes_create', a); await started;
    const secondId = crypto.randomUUID(), abort = new AbortController();
    const second = c.service.run('notes_create', { projectId: null, operationId: secondId, title: 'queued', source: '' }, abort.signal);
    try {
      await vi.waitFor(async () => { expect((await repo.operations.get(secondId))?.phase).toBe('queued'); });
      expect((await c.service.run('operations_get', { projectId: null, operationId: secondId })).data.operationPhase).toBe('queued');
      expect((await c.service.run('operations_get', { projectId: null, operationId: a.operationId })).data.operationPhase).toBe('running');
      expect((await c.service.run('notes_read', { projectId: null, noteId: a.operationId, source: 'saved' })).data.source).toBe(a.source);
      abort.abort();
    } finally { release(); }
    expect((await first).state).toBe('committed'); expect((await second).state).toBe('cancelled');
    expect(await repo.find(secondId)).toBeNull();
  });
  it('rechecks authority after journal publication before submitting the native note transaction', async () => {
    const port = new MemoryDrafts(), c = connect(repo, port), note = await repo.create({ title: 'original', content: markdownContent('old') });
    await c.workspace.getState().openNote(note.id); c.workspace.getState().edit({ title: 'fixed', content: markdownContent('new') });
    const s = c.workspace.getState().session!, a = { projectId: null, noteId: note.id, sessionId: s.sessionId, localVersion: 1, expectedRevision: 1, operationId: crypto.randomUUID() };
    const write = port.write.bind(port), save = vi.spyOn(repo, 'save');
    vi.spyOn(port, 'write').mockImplementation(async r => { await write(r); if (r.pending) c.setGrant(null); });
    expect((await c.service.run('notes_save', a)).error?.code).toBe('permission_denied');
    expect(save).not.toHaveBeenCalled(); expect((await repo.get(note.id)).revision).toBe(1);
    expect(await c.workspace.getState().save(true)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect((await repo.operations.get(a.operationId))?.recovery?.save?.draft.title).toBe('fixed');
    expect(port.records.get(s.sessionId)?.pending?.operationId).toBe(a.operationId);
  });
});
