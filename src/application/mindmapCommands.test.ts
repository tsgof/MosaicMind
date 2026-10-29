import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { createRequire } from 'node:module';
import { SqliteNoteRepository, type SqlClient } from '../repositories/sqliteNoteRepository';
import { createWorkspaceStore } from '../state/workspace';
import { createApplicationService, type Grant } from './service';
import { MCP_FRAME_BYTES, toolFrameBytes } from './mcpFrame';
import { requests, resultSchema } from './contracts';
import { createMcpSession } from './mcp';
import { MemoryMindmaps } from '../test/memoryMindmaps';
import { MindmapWorkspace } from '../mindmap/workspace';
import { operationRecordSchema } from './operationRepository';
import type * as DocumentExports from '../services/documentExport';
import { newDocument } from '../mindmap/domain';
import { nativeExportFiles } from '../services/documentExport';

vi.mock('../services/documentExport', async importOriginal => ({ ...await importOriginal<typeof DocumentExports>(), nativeExportFiles: { inspect: vi.fn(), select: vi.fn(), prepare: vi.fn(), publish: vi.fn(), cancel: vi.fn() } }));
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
const actions = ['read', 'draft_read', 'navigate', 'create', 'edit', 'save', 'export'] as const;
const tree = () => ({ projectId: null, operationId: crypto.randomUUID(), title: '项目实施计划', topics: [
  { id: 'root', parentId: null, order: 0, text: '项目实施计划' },
  ...['目标', '阶段安排', '技术方案', '风险', '验收标准'].flatMap((text, i) => [
    { id: `b${i}`, parentId: 'root', order: i, text },
    { id: `b${i}a`, parentId: `b${i}`, order: 0, text: `${text}：子主题一 🧩` },
    { id: `b${i}b`, parentId: `b${i}`, order: 1, text: `${text}：子主题二 é` },
  ]),
] });
describe('Markdown + independent map application closure with durable SQL ledger', () => {
  let db: Database, notes: SqliteNoteRepository, port: MemoryMindmaps, maps: MindmapWorkspace;
  let g: Grant | null;
  let workspace: ReturnType<typeof createWorkspaceStore>, service: ReturnType<typeof createApplicationService>;
  const cleanup: (() => void)[] = [];
  const connect = () => createApplicationService(notes, workspace, () => g, maps);
  const fixed = (id: string) => { const s = maps.get(id)!; return { projectId: null, mapId: id, sessionId: s.sessionId, localVersion: s.version, expectedRevision: s.revision, operationId: crypto.randomUUID() }; };
  beforeEach(async () => {
    vi.clearAllMocks();
    const SQL = await initSqlJs({ locateFile: () => wasm }); db = new SQL.Database();
    for (const [, sql] of Object.entries(migrations).sort(([a], [b]) => a.localeCompare(b))) db.run(sql as string);
    notes = new SqliteNoteRepository(new Client(db)); port = new MemoryMindmaps(); maps = new MindmapWorkspace(port);
    workspace = createWorkspaceStore(notes, 60000);
    g = { clientId: crypto.randomUUID(), principalId: crypto.randomUUID(), projectId: null, objects: 'all', actions, mindmaps: { objects: 'all', actions } };
    service = connect();
  });
  afterEach(() => { cleanup.splice(0).forEach(f => f()); maps.dispose(); workspace.getState().dispose(); db.close(); });
  it('creates Chinese Markdown and a 16-topic tree, pages the fixed saved snapshot, preserves active drafts, and retries without duplicate revisions', async () => {
    const md = { projectId: null, operationId: crypto.randomUUID(), title: '项目实施计划', source: '# 项目实施计划\r\n\r\n目标 🧩 é  \r\n' };
    const n = await service.run('notes_create', md); expect(n.state).toBe('committed');
    await workspace.getState().openNote(n.noteId!);
    workspace.getState().edit({ projectId: null, title: md.title, content: { format: 'markdown', schemaVersion: 1, source: '用户草稿', textFormat: { encoding: 'utf-8', bom: false, eol: 'lf' } } });
    const original = workspace.getState().session;
    const a = tree(), r = await service.run('mindmaps_create', a);
    expect(r.state).toBe('committed'); expect(r.object).toEqual({ kind: 'mindmap', id: a.operationId }); expect(r.noteId).toBeNull();
    expect(r.data.mapReceipt).toEqual(port.receipts.get(a.operationId));
    expect(workspace.getState().session).toBe(original); expect(maps.store.getState().activeId).toBeNull();
    expect(await connect().run('mindmaps_create', a)).toEqual(r);
    expect((await service.run('mindmaps_create', { ...a, title: 'other' })).error?.code).toBe('operation_mismatch');
    const topics = [];
    for (let offset = 0; ;) {
      const page = await service.run('mindmaps_read', { projectId: null, mapId: a.operationId, source: 'saved', expectedRevision: 1, offset });
      expect(resultSchema.safeParse(page).success).toBe(true); topics.push(...page.data.mapPage!.topics);
      if (page.data.mapPage!.nextOffset === null) break; offset = page.data.mapPage!.nextOffset;
    }
    expect(topics.map(t => t.text)).toEqual(a.topics.map(t => t.text));
    expect(port.records.size).toBe(1); expect(port.receipts.size).toBe(1);
    const reopened = new MindmapWorkspace(port); cleanup.push(() => reopened.dispose()); await reopened.initialize(); await reopened.open(a.operationId);
    expect(reopened.get()?.document.topics).toHaveLength(16);
    expect((await service.run('notes_read', { projectId: null, noteId: n.noteId, source: 'saved' })).data.source).toBe(md.source);
  });
  it('dynamically pages long Unicode and worst escaped topics within the complete MCP frame and supports summaries and selection', async () => {
    const a = tree();
    a.topics = Array.from({ length: 130 }, (_, i) => ({ id: `t${i}`, parentId: i ? 't0' : null, order: i, text: `主题 ${i}` }));
    const created = await service.run('mindmaps_create', a); expect(created.state).toBe('committed');
    const read = { projectId: null, mapId: a.operationId, source: 'saved', expectedRevision: 1 };
    const first = await service.run('mindmaps_read', read); expect(first.data.mapPage?.topics).toHaveLength(128); expect(first.data.mapPage?.nextOffset).toBe(128);
    expect((await service.run('mindmaps_read', { ...read, offset: 128 })).data.mapPage?.topics).toHaveLength(2);
    const selected = await service.run('mindmaps_read', { ...read, topicIds: ['t1', 't5'] }); expect(selected.data.mapPage?.topics.map(t => t.id)).toEqual(['t1', 't5']);
    const summary = await service.run('mindmaps_read', { ...read, summary: true }); expect(summary.data.mapPage).toMatchObject({ summaryOnly: true, topics: [], total: 130 });
    const subtree = await service.run('mindmaps_read', { ...read, subtreeId: 't1' }); expect(subtree.data.mapPage?.topics.map(t => t.id)).toEqual(['t1']);
    const large = { ...tree(), operationId: crypto.randomUUID(), topics: [
      { id: 'root', parentId: null, order: 0, text: '\u0000'.repeat(4096), note: '\u0000'.repeat(65536) },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `long${i}`, parentId: 'root', order: i, text: 'Unicode', note: '文🧩é'.repeat(10000) })),
    ] };
    expect((await service.run('mindmaps_create', large)).state).toBe('committed');
    let offset = 0; const received = [];
    for (let calls = 0; calls < 10; calls++) {
      const page = await service.run('mindmaps_read', { ...read, mapId: large.operationId, offset });
      expect(page.error).toBeNull(); expect(toolFrameBytes(page)).toBeLessThanOrEqual(MCP_FRAME_BYTES);
      expect(page.data.mapPage!.topics.length).toBeGreaterThan(0); received.push(...page.data.mapPage!.topics);
      const next = page.data.mapPage!.nextOffset; if (next === null) break; expect(next).toBeGreaterThan(offset); offset = next;
    }
    expect(received.map(t => t.note)).toEqual(large.topics.map(t => t.note));
  });
  it('does not disclose a page after a native metadata recheck detects a revision change, movement or revocation', async () => {
    const a = tree(); await service.run('mindmaps_create', a);
    const metadata = vi.fn(async () => ({ projectId: null, revision: 1, deletedAt: null }));
    const portWithMetadata = Object.assign(port, { metadata });
    expect(portWithMetadata).toBe(port);
    const read = { projectId: null, mapId: a.operationId, source: 'saved', expectedRevision: 1 };
    metadata.mockImplementationOnce(async () => ({ projectId: null, revision: 2, deletedAt: null }));
    expect((await service.run('mindmaps_read', read)).data).toEqual({});
    metadata.mockImplementationOnce(async () => { g = null; return { projectId: null, revision: 1, deletedAt: null }; });
    expect((await service.run('mindmaps_read', read)).data).toEqual({});
  });
  it('pages original UTF-16 Markdown without emitting lone surrogates or splitting CRLF', async () => {
    const source = 'a🧩\r\n文é';
    const n = await service.run('notes_create', { projectId: null, operationId: crypto.randomUUID(), title: '范围', source });
    const args = { projectId: null, noteId: n.noteId, source: 'saved', expectedRevision: 1, limit: 2 };
    let joined = '', offset = 0;
    for (;;) { const page = await service.run('notes_read', { ...args, offset }); expect(page.error).toBeNull(); joined += page.data.source; if (page.data.nextOffset === null) break; offset = page.data.nextOffset!; }
    expect(joined).toBe(source);
    expect((await service.run('notes_read', { ...args, offset: 2 })).error?.code).toBe('invalid_arguments');
    expect((await service.run('notes_read', { ...args, offset: 3, limit: 1 })).error?.code).toBe('invalid_arguments');
  });
  it('keeps note permissions separate, checks drafts and new-object visibility, and enforces project/object/result narrowing', async () => {
    const a = tree(); g = { ...g!, mindmaps: { objects: [], actions } };
    expect((await service.run('mindmaps_create', a)).error?.code).toBe('permission_denied');
    g = { ...g!, mindmaps: { objects: 'all', actions } }; expect((await service.run('mindmaps_create', a)).state).toBe('committed');
    g = { ...g!, mindmaps: { objects: 'all', actions: ['read', 'create'] } };
    expect((await service.run('mindmaps_read', { projectId: null, mapId: a.operationId, source: 'draft', expectedRevision: 1 })).error?.code).toBe('permission_denied');
    g = { ...g!, mindmaps: { objects: [], actions } };
    expect((await service.run('operations_get', { projectId: null, operationId: a.operationId })).error?.code).toBe('not_visible');
    expect((await service.run('operations_list', { projectId: null })).data.operations).toEqual([]);
    g = { ...g!, mindmaps: { objects: 'all', actions } };
    const saved = port.records.get(a.operationId)!; saved.document.projectId = crypto.randomUUID();
    expect((await service.run('operations_get', { projectId: null, operationId: a.operationId })).error?.code).toBe('not_visible');
    expect((await service.run('operations_list', { projectId: null })).data.operations).toEqual([]);
  });
  it('filters notes by action before task pagination for a map-only grant, including hidden cursors', async () => {
    for (let i = 0; i < 51; i++) expect((await service.run('notes_create', { projectId: null, operationId: `00000000-0000-4000-8000-${i.toString().padStart(12, '0')}`, title: 'hidden task', source: '' })).state).toBe('committed');
    const a = { ...tree(), operationId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }; expect((await service.run('mindmaps_create', a)).state).toBe('committed');
    // The synthetic map port has no SQL storage; mirror its domain header only for this real SQL pagination test.
    const current = port.records.get(a.operationId)!;
    db.run('INSERT INTO mindmap_documents(id,title,root_topic_id,revision,snapshot_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', [a.operationId, a.title, 'root', 1, JSON.stringify(current.document), current.createdAt, current.updatedAt]);
    g = { ...g!, actions: [], mindmaps: { objects: 'all', actions: ['read'] } };
    const page = await service.run('operations_list', { projectId: null });
    expect(page.data.operations?.map(r => r.operationId)).toEqual([a.operationId]); expect(page.data.nextOperation).toBeNull();
  });
  it('preflights a whole batch before any mutation and gives successful edits one undo boundary with exact version conflicts', async () => {
    const a = tree(); await service.run('mindmaps_create', a); await maps.open(a.operationId);
    const before = maps.get()!, command = fixed(a.operationId);
    const bad = await service.run('mindmaps_edit', { ...command, commands: [{ type: 'topics', ids: ['root'], patch: { text: 'changed' } }, { type: 'move', ids: ['root'], parentId: 'b0', index: 0 }] });
    expect(bad.state).not.toBe('draft_applied'); expect(maps.get()!.document).toBe(before.document); expect(maps.get()!.history).toHaveLength(0);
    const args = { ...command, operationId: crypto.randomUUID(), commands: [{ type: 'add', id: 'stable-new', parentId: 'root', text: '新增' }, { type: 'topics', ids: ['b0'], patch: { note: '备注', collapsed: true } }, { type: 'document', patch: { layout: 'right' } }] };
    const edited = await service.run('mindmaps_edit', args); expect(edited.state).toBe('draft_applied'); expect(maps.get()!.history).toHaveLength(1);
    expect(await service.run('mindmaps_edit', args)).toEqual(edited); expect(maps.get()!.history).toHaveLength(1);
    expect((await service.run('mindmaps_edit', { ...command, operationId: crypto.randomUUID(), commands: [{ type: 'delete', ids: ['b0'], promote: false }] })).state).toBe('conflict');
    const save = fixed(a.operationId); port.lose = true;
    const persisted = await service.run('mindmaps_save', save); expect(persisted.state).toBe('committed'); expect(persisted.revision).toBe(2);
    expect((await connect().run('mindmaps_save', save)).revision).toBe(2);
    expect((await service.run('mindmaps_read', { projectId: null, mapId: a.operationId, source: 'saved', expectedRevision: 1 })).state).toBe('conflict');
    expect(maps.get()!.history).toHaveLength(1); maps.history(false); expect(maps.get()!.document).toEqual(before.document);
  });
  it('recovers original receipt after ledger crash and rejects second-client revisions without rebasing', async () => {
    const commits = vi.spyOn(port, 'commit');
    const a = tree(); const r = await service.run('mindmaps_create', a);
    const row = (await notes.operations.get(a.operationId))!;
    const intent = commits.mock.calls[0]![0];
    await notes.operations.put({ ...row, result: null, phase: 'running', recovery: { command: 'mindmaps_create', args: a, mapIntent: intent } });
    const originalGrant = g; g = null; expect((await service.run('operations_get', { projectId: null, operationId: a.operationId })).error?.code).toBe('permission_denied');
    g = { ...originalGrant!, clientId: crypto.randomUUID() };
    const recovered = await connect().run('operations_get', { projectId: null, operationId: a.operationId }); expect(recovered.data.mapReceipt).toEqual(r.data.mapReceipt);
    await maps.open(a.operationId); const stale = fixed(a.operationId); port.records.get(a.operationId)!.revision = 2;
    expect((await service.run('mindmaps_edit', { ...stale, commands: [{ type: 'topics', ids: ['root'], patch: { text: 'wrong' } }] })).state).toBe('conflict');
    expect(maps.get()!.revision).toBe(1);
  });
  it('resumes an unsubmitted create from its original recovery checkpoint without switching active documents', async () => {
    const a = tree(); vi.spyOn(port, 'commit').mockRejectedValueOnce(Error('precommit failure'));
    expect((await service.run('mindmaps_create', a)).state).toBe('unknown'); expect(port.records.size).toBe(0);
    maps.dispose(); maps = new MindmapWorkspace(port); await maps.initialize(); expect(maps.get(a.operationId)?.phase).toBe('recoveryHold');
    g = { ...g!, clientId: crypto.randomUUID() };
    const r = await connect().run('operations_retry', { projectId: null, operationId: a.operationId });
    expect(r.state).toBe('committed'); expect(r.data.mapReceipt?.operationId).toBe(a.operationId); expect(port.records.size).toBe(1);
    expect(maps.store.getState().activeId).toBeNull();
  });
  it('lets trusted workspace reconcile an already committed lost receipt after revocation without a second write', async () => {
    const a = tree(); port.lose = true;
    expect((await service.run('mindmaps_create', a)).state).toBe('committed'); expect(maps.get(a.operationId)?.phase).toBe('unknown');
    const commit = vi.spyOn(port, 'commit'); g = null;
    expect(await maps.save(a.operationId)).toBe(true); expect(commit).not.toHaveBeenCalled();
    expect(maps.get(a.operationId)?.phase).toBe('saved'); expect(port.records.get(a.operationId)?.revision).toBe(1);
  });
  it('holds exact pending save across restart and explicitly resumes the original operation after reauthorization', async () => {
    const a = tree(); await service.run('mindmaps_create', a); await maps.open(a.operationId);
    await service.run('mindmaps_edit', { ...fixed(a.operationId), commands: [{ type: 'topics', ids: ['root'], patch: { text: '恢复中的固定草稿' } }] });
    const save = fixed(a.operationId);
    vi.spyOn(port, 'commit').mockRejectedValueOnce(Error('precommit failure'));
    expect((await service.run('mindmaps_save', save)).state).toBe('unknown');
    maps.dispose(); maps = new MindmapWorkspace(port); await maps.initialize();
    expect(maps.get(a.operationId)?.phase).toBe('recoveryHold');
    g = { ...g!, clientId: crypto.randomUUID() };
    const resumed = await connect().run('operations_retry', { projectId: null, operationId: save.operationId });
    expect(resumed.state).toBe('committed'); expect(resumed.data.mapReceipt?.operationId).toBe(save.operationId);
    expect(port.records.get(a.operationId)?.revision).toBe(2);
    expect(port.records.get(a.operationId)?.document.topics[0]?.text).toBe('恢复中的固定草稿');
  });
  it('cancels queued map writes with map-only permission and never reports committed work as rolled back', async () => {
    const a = tree(); await service.run('mindmaps_create', a);
    g = { ...g!, actions: [], mindmaps: { objects: 'all', actions } };
    let release!: () => void;
    const original = port.commit.bind(port);
    vi.spyOn(port, 'commit').mockImplementationOnce(async intent => { await new Promise<void>(r => { release = r; }); return original(intent); });
    const first = tree(), second = tree();
    const running = service.run('mindmaps_create', first);
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    const queued = service.run('mindmaps_create', second);
    await vi.waitFor(async () => expect((await notes.operations.get(second.operationId))?.phase).toBe('queued'));
    const cancelling = service.run('operations_cancel', { projectId: null, operationId: second.operationId });
    await Promise.resolve(); release();
    expect((await running).state).toBe('committed'); expect((await queued).state).toBe('cancelled'); expect((await cancelling).state).toBe('cancelled');
    expect((await service.run('operations_cancel', { projectId: null, operationId: first.operationId })).state).toBe('committed');
    expect(port.records.has(second.operationId)).toBe(false);
  });
  it('rechecks revocation after checkpoint and never lets autosave bypass an external save guard', async () => {
    const a = tree(); await service.run('mindmaps_create', a); await maps.open(a.operationId);
    await service.run('mindmaps_edit', { ...fixed(a.operationId), commands: [{ type: 'topics', ids: ['root'], patch: { text: '保留草稿' } }] });
    const checkpoint = port.checkpoint.bind(port);
    vi.spyOn(port, 'checkpoint').mockImplementationOnce(async record => { await checkpoint(record); g = null; });
    const saved = await service.run('mindmaps_save', fixed(a.operationId));
    expect(saved.state).not.toBe('committed'); expect(port.records.get(a.operationId)?.revision).toBe(1);
    await maps.save(a.operationId); expect(port.records.get(a.operationId)?.revision).toBe(1);
    expect(maps.get(a.operationId)?.document.topics[0]?.text).toBe('保留草稿');
  });
  it('exposes strict schemas to standard MCP discovery and rejects malformed tree, unknown fields and arbitrary export paths', async () => {
    const mcp = createMcpSession(service);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic', version: '1' } } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const list = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { name: string; inputSchema: { additionalProperties: boolean } }[] } };
    expect(list.result.tools.map(t => t.name)).toEqual(Object.keys(requests)); expect(list.result.tools.every(t => t.inputSchema.additionalProperties === false)).toBe(true);
    expect(requests.documents_export_source.safeParse({ projectId: null, object: { kind: 'mindmap', id: crypto.randomUUID() }, operationId: crypto.randomUUID(), expectedRevision: 1, path: 'C:/arbitrary' }).success).toBe(false);
    const a = tree(); a.topics[1]!.id = 'root'; const bad = await service.run('mindmaps_create', a); expect(bad.state).not.toBe('committed'); expect(port.records.size).toBe(0);
    expect(operationRecordSchema.safeParse({}).success).toBe(false);
    const d = newDocument(null); expect(d.topics).toHaveLength(1);
  });
  it('rechecks current object visibility after native target selection and prevents publishing a narrowed source', async () => {
    const created = await service.run('notes_create', { projectId: null, operationId: crypto.randomUUID(), title: '固定正文', source: '私有正文' });
    const a = { projectId: null, object: { kind: 'note', id: created.noteId }, expectedRevision: 1, operationId: crypto.randomUUID() };
    expect((await service.run('documents_export_source', a)).state).toBe('awaiting_user');
    vi.mocked(nativeExportFiles.inspect).mockResolvedValue(null);
    vi.mocked(nativeExportFiles.select).mockImplementationOnce(async () => {
      db.run('UPDATE notes SET deleted_at=? WHERE id=?', [new Date().toISOString(), created.noteId!]);
      return { state: 'authorized', name: 'synthetic.md', issues: [], completed: 0, files: [] };
    });
    vi.mocked(nativeExportFiles.prepare).mockResolvedValue({ state: 'ready', name: 'synthetic.md', issues: [], completed: 1, files: [] });
    expect(await service.confirmExport(a.operationId)).toBeNull();
    expect(nativeExportFiles.publish).not.toHaveBeenCalled(); expect(nativeExportFiles.cancel).toHaveBeenCalledWith(a.operationId);
  });
  it('requires explicit source-export permission and trusted confirmation, retains a fixed snapshot, and verifies actual publication result', async () => {
    const n = await service.run('notes_create', { projectId: null, operationId: crypto.randomUUID(), title: '原文', source: '原文 🧩\r\n' });
    const a = { projectId: null, object: { kind: 'note', id: n.noteId }, expectedRevision: 1, operationId: crypto.randomUUID() };
    const authorized = g!; g = { ...g!, actions: ['read', 'create'] };
    expect((await service.run('documents_export_source', a)).error?.code).toBe('permission_denied');
    g = authorized;
    expect((await service.run('documents_export_source', a)).state).toBe('awaiting_user'); expect(nativeExportFiles.select).not.toHaveBeenCalled();
    const published = { state: 'published' as const, name: '原文.md', location: 'synthetic-selected', issues: [], completed: 1, files: [{ name: '原文.md', sha256: 'a'.repeat(64), size: 17 }] };
    vi.mocked(nativeExportFiles.inspect).mockResolvedValueOnce(null).mockResolvedValue(published);
    vi.mocked(nativeExportFiles.select).mockResolvedValue({ ...published, state: 'authorized' });
    vi.mocked(nativeExportFiles.prepare).mockResolvedValue({ ...published, state: 'ready' });
    vi.mocked(nativeExportFiles.publish).mockResolvedValue(published);
    const r = await service.confirmExport(a.operationId); expect(r?.state).toBe('committed'); expect(r?.data.file?.files).toEqual(published.files);
    expect(nativeExportFiles.select).toHaveBeenCalledWith(expect.objectContaining({ source: '原文 🧩\r\n', revision: 1, id: a.operationId }));
    expect((await service.run('operations_cancel', { projectId: null, operationId: a.operationId })).state).toBe('committed');
    expect(await connect().run('operations_get', { projectId: null, operationId: a.operationId })).toEqual(r);
  });
});
