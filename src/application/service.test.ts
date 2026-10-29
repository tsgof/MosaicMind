import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryOperations } from '../test/memoryOperations';
import { MemoryOrganization } from '../test/memoryOrganization';
import { type Note, type NoteDraft, RepositoryError } from '../domain/notes';
import { markdownContent, richTextContent } from '../domain/noteContent';
import type { SaveIntent } from '../domain/draftRecovery';
import { createWorkspaceStore } from '../state/workspace';
import { createApplicationService, type Grant } from './service';
import { attachMarkdownEditor } from './editorPort';
import { validateSourcePatches } from './markdownPatch';
import { createMcpSession } from './mcp';
import { analyzeMarkdown } from '../services/markdownPipeline';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: () => ({
  analyze: async (request: { source: string; noteId: string; localVersion: number }) => ({ ...request, analysis: analyzeMarkdown(request.source) }),
  dispose() {},
}) }));

class Repository extends MemoryOrganization {
  operations = new MemoryOperations();
  records = new Map<string, Note>();
  receipts = new Map<string, { request: string; note: Note }>();
  loseReceipt = false;
  async list() { return [...this.records.values()]; }
  async get(id: string) { const n = await this.find(id); if (!n) throw Error('not found'); return n; }
  async create(draft: NoteDraft, operationId = crypto.randomUUID()) {
    const previous = this.records.get(operationId); if (previous) return previous;
    const now = new Date().toISOString();
    const n: Note = { ...draft, id: operationId, plainText: '', excerpt: '', revision: 1, createdAt: now, updatedAt: now, deletedAt: null };
    this.records.set(n.id, structuredClone(n)); return n;
  }
  async save(id: string, draft: NoteDraft, revision: number, operationId = crypto.randomUUID()) {
    const request = JSON.stringify({ id, draft, revision }), prior = this.receipts.get(operationId);
    if (prior) { if (prior.request !== request) throw Error('mismatch'); return prior.note; }
    const old = await this.get(id);
    if (old.revision !== revision) throw new RepositoryError('conflict', 'conflict');
    const note = { ...old, ...structuredClone(draft), revision: revision + 1 };
    this.records.set(id, note); this.receipts.set(operationId, { request, note });
    if (this.loseReceipt) { this.loseReceipt = false; throw Error('lost response'); }
    return note;
  }
  override async inspectSave(r: SaveIntent) {
    const receipt = this.receipts.get(r.operationId);
    return receipt?.request === JSON.stringify({ id: r.id, draft: r.draft, revision: r.revision }) ? receipt.note : null;
  }
  async setDeleted(id: string) { return this.get(id); }
}
const dispose: (() => void)[] = [];
afterEach(() => dispose.splice(0).forEach(f => f()));
async function setup() {
  const repository = new Repository(), store = createWorkspaceStore(repository, 60000);
  dispose.push(() => store.getState().dispose());
  let grant: Grant | null = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all', actions: ['read', 'draft_read', 'navigate', 'create', 'edit', 'save'] };
  const service = createApplicationService(repository, store, () => grant);
  const note = await repository.create({ projectId: null, title: 'synthetic', content: markdownContent('A🧩\r\né  \r\n```x\r\nraw\r\n```\r\n') });
  await store.getState().openNote(note.id);
  const session = store.getState().session!;
  return { repository, store, service, note, session, grant: (g: Grant | null) => { grant = g; },
    args: () => ({ projectId: null, noteId: note.id, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision, operationId: crypto.randomUUID() }) };
}
describe('typed application / MCP boundaries', () => {
  it('continues the original lossy-copy operation only through trusted UI approval, preserving source session', async () => {
    const c = await setup();
    c.store.getState().edit({ title: '旧文档', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'legacy', marks: [{ type: 'bold' }] }] }] }) });
    const args = c.args(), before = structuredClone(c.session.draft);
    expect((await c.service.run('notes_markdown_copy', { ...args, confirmed: true })).error?.code).toBe('invalid_arguments');
    expect((await c.service.run('notes_markdown_copy', args)).state).toBe('awaiting_user');
    expect((await c.service.run('notes_markdown_copy', args)).state).toBe('awaiting_user');
    expect(c.repository.records.size).toBe(1); expect(c.service.pendingConfirmations()).toHaveLength(1);
    const result = await c.service.confirm(args.operationId, true);
    expect(result?.state).toBe('committed'); expect(result?.noteId).toBe(args.operationId);
    expect(c.store.getState().session).toBe(c.session); expect(c.session.draft).toEqual(before);
    const status = await c.service.run('operations_get', { projectId: null, operationId: args.operationId });
    expect(status).toEqual(result); expect(c.repository.records.size).toBe(2);
    expect(await c.service.confirm(args.operationId, true)).toBeNull();
    c.grant({ clientId: 'same', projectId: null, objects: [c.note.id], actions: ['read'] });
    expect((await c.service.run('operations_get', { projectId: null, operationId: args.operationId })).error?.code).toBe('not_visible');
  });
  it.each(['changed', 'expired', 'revoked', 'rejected'])('invalidates or rejects a pending confirmation when %s', async reason => {
    const c = await setup();
    c.store.getState().edit({ title: '旧文档', content: richTextContent({ type: 'doc', content: [{ type: 'paragraph' }] }) });
    const args = c.args(); await c.service.run('notes_markdown_copy', args);
    if (reason === 'changed') c.store.getState().edit({ ...c.session.draft, title: 'later input' });
    if (reason === 'revoked') c.grant(null);
    const clock = reason === 'expired' ? vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 300001) : null;
    try {
      const result = await c.service.confirm(args.operationId, reason !== 'rejected');
      expect(result?.state).toBe(reason === 'rejected' ? 'cancelled' : 'failed'); expect(c.repository.records.size).toBe(1);
    } finally { clock?.mockRestore(); }
  });
  it('denies malformed unauthorised calls without touching repository or disclosing state', async () => {
    const c = await setup(); c.grant(null);
    const read = vi.spyOn(c.repository, 'find');
    const r = await c.service.run('notes_read', { noteId: c.note.id, confirmed: true });
    expect(r.error?.code).toBe('permission_denied'); expect(r.noteId).toBeNull(); expect(r.data).toEqual({}); expect(read).not.toHaveBeenCalled();
  });
  it('enforces project/object/draft grants and rejects unknown fields', async () => {
    const c = await setup();
    expect((await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'draft', confirmed: true })).error?.code).toBe('invalid_arguments');
    c.grant({ clientId: 'x', projectId: null, objects: [c.note.id], actions: ['read'] });
    expect((await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'draft' })).error?.code).toBe('permission_denied');
    expect((await c.service.run('notes_read', { projectId: crypto.randomUUID(), noteId: c.note.id, source: 'saved' })).error?.code).toBe('permission_denied');
    expect((await c.service.run('notes_read', { projectId: null, noteId: crypto.randomUUID(), source: 'saved' })).error?.code).toBe('permission_denied');
    expect((await c.service.run('notes_list', { projectId: null })).error?.code).toBe('permission_denied');
  });
  it('rechecks list authorization after an asynchronous read narrows to object-only access', async () => {
    const c = await setup(), original = c.repository.listPage.bind(c.repository);
    vi.spyOn(c.repository, 'listPage').mockImplementationOnce(async (...args) => {
      const page = await original(...args);
      c.grant({ clientId: 'same', projectId: null, objects: [c.note.id], actions: ['read'] });
      return page;
    });
    const result = await c.service.run('notes_list', { projectId: null });
    expect(result.error?.code).toBe('permission_denied'); expect(result.data).toEqual({});
  });
  it('bounds raw source reads, distinguishes saved/draft, preserves CRLF Unicode and unknown syntax', async () => {
    const c = await setup(), source = c.note.content.format === 'markdown' ? c.note.content.source : '';
    c.store.getState().edit({ title: 'draft', content: markdownContent(source + 'draft') });
    const saved = await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'saved', limit: 3 });
    const draft = await c.service.run('notes_read', { projectId: null, noteId: c.note.id, source: 'draft', offset: source.length });
    expect(saved.data.source).toBe('A🧩'); expect(saved.data.nextOffset).toBe(3); expect(saved.sessionId).toBeNull();
    expect(draft.data.source).toBe('draft'); expect(draft.localVersion).toBe(1);
  });
  it('applies through registered editor once, binds operation identity, rejects stale edits and revocation replay', async () => {
    const c = await setup();
    const patch = vi.fn(patches => {
      const d = c.session.draft; if (d.content.format !== 'markdown') return false;
      let text = d.content.source;
      for (const p of [...patches].reverse()) text = text.slice(0, p.from) + p.insert + text.slice(p.to);
      c.store.getState().edit({ ...d, content: { ...d.content, source: text } }); return true;
    });
    dispose.push(attachMarkdownEditor(c.store, { patch }));
    const a = { ...c.args(), patches: [{ from: 0, to: 1, expected: 'A', insert: '新' }] };
    expect((await c.service.run('notes_patch', a)).state).toBe('draft_applied');
    expect((await c.service.run('notes_patch', a)).localVersion).toBe(1); expect(patch).toHaveBeenCalledTimes(1);
    expect((await c.service.run('notes_patch', { ...a, patches: [{ ...a.patches[0]!, insert: 'other' }] })).error?.code).toBe('operation_mismatch');
    expect((await c.service.run('notes_patch', { ...a, operationId: crypto.randomUUID() })).error?.code).toBe('version_conflict');
    c.grant(null); expect((await c.service.run('notes_patch', a)).error?.code).toBe('permission_denied');
  });
  it('continues the same operation after IME and awaiting-user states', async () => {
    const c = await setup(); dispose.push(attachMarkdownEditor(c.store, { patch: () => true }));
    const args = { ...c.args(), patches: [{ from: 0, to: 1, expected: 'A', insert: 'B' }] };
    c.store.getState().setComposition(true);
    expect((await c.service.run('notes_patch', args)).error?.code).toBe('ime_busy');
    c.store.getState().setComposition(false);
    expect((await c.service.run('notes_patch', args)).state).toBe('draft_applied');
  });
  it('uses original save receipt after a lost response and never advances revision twice', async () => {
    const c = await setup(); c.store.getState().edit({ title: 'changed', content: markdownContent('new') });
    c.repository.loseReceipt = true;
    const a = c.args(), first = await c.service.run('notes_save', a);
    expect(first.state).toBe('committed'); expect(first.data.receipt?.revision).toBe(2);
    expect(await c.service.run('notes_save', a)).toEqual(first);
    expect(c.repository.records.get(c.note.id)?.revision).toBe(2);
    expect(c.store.getState().saveStatus).toBe('error'); // receipt does not clear an unresolved coordinator draft
  });
  it('queries and retries the original committed operation after the RPC response is lost', async () => {
    const c = await setup(), a = { projectId: null, operationId: crypto.randomUUID(), title: 'fixed', source: 'original' };
    const mcp = createMcpSession({ run: async (...args) => { await c.service.run(...args); throw Error('synthetic transport response loss'); } });
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'notes_create', arguments: a } })).toMatchObject({ id: 2, error: { code: -32603 } });
    const original = await c.service.run('operations_get', { projectId: null, operationId: a.operationId });
    expect(original.state).toBe('committed'); expect(original.revision).toBe(1);
    expect(await c.service.run('notes_create', a)).toEqual(original); expect(c.repository.records.size).toBe(2);
  });
  it('retains an original unknown task and gives an actionable storage message when ledger acknowledgement runs out of disk', async () => {
    const c = await setup(), a = { projectId: null, operationId: crypto.randomUUID(), title: 'fixed', source: 'committed before disk pressure' };
    const put = c.repository.operations.put.bind(c.repository.operations);
    vi.spyOn(c.repository.operations, 'put').mockImplementation(async r => { if (r.result?.state === 'committed') throw Error('SQLITE_FULL: database or disk is full'); await put(r); });
    const result = await c.service.run('notes_create', a); expect(result.state).toBe('unknown'); expect(result.error?.message).toContain('存储空间不足');
    expect(c.repository.records.get(a.operationId)?.revision).toBe(1); expect((await c.repository.operations.get(a.operationId))?.recovery).not.toBeNull();
  });
  it('retains the UI draft when another writer changes the persistent revision', async () => {
    const c = await setup(); c.store.getState().edit({ title: 'unsaved', content: markdownContent('user input') });
    const a = c.args(); c.repository.records.set(c.note.id, { ...c.note, revision: 2 });
    expect((await c.service.run('notes_save', a)).state).toBe('conflict');
    expect(c.session.baseRevision).toBe(1); expect(c.session.draft.title).toBe('unsaved');
  });
  it('rejects reuse with different arguments across two clients on the same workspace', async () => {
    const c = await setup(), grant: Grant = { clientId: 'second-native-connection', projectId: null, objects: 'all', actions: ['read', 'create'] };
    const second = createApplicationService(c.repository, c.store, () => grant);
    const operationId = crypto.randomUUID();
    expect((await c.service.run('notes_create', { projectId: null, operationId, title: 'first', source: '' })).state).toBe('committed');
    expect((await second.run('notes_create', { projectId: null, operationId, title: 'changed by second', source: '' })).error?.code).toBe('not_visible');
  });
  it('refuses surrogate, CRLF, overlap and stale-text patches; does not normalise combining characters', () => {
    const source = 'A🧩\r\né';
    for (const p of [[{ from: 2, to: 3, expected: '\uddf9', insert: '' }], [{ from: 4, to: 5, expected: '\n', insert: '' }], [{ from: 0, to: 1, expected: 'old', insert: '' }],
      [{ from: 0, to: 2, expected: 'A\ud83e', insert: '' }, { from: 1, to: 3, expected: '🧩', insert: '' }]]) expect(() => validateSourcePatches(source, p)).toThrow();
    expect(() => validateSourcePatches(source, [{ from: 5, to: 7, expected: 'é', insert: 'é' }])).not.toThrow();
  });
  it('negotiates a pinned protocol, requires initialized, validates calls and emits structured failures', async () => {
    const c = await setup(), mcp = createMcpSession(c.service);
    const rpc = (id: number, method: string, params?: unknown) => mcp.handle({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
    expect(await rpc(0, 'server/discover')).toMatchObject({ error: { code: -32601 } });
    expect(await rpc(1, 'tools/list')).toMatchObject({ error: { code: -32002 } });
    expect(await rpc(2, 'initialize', { _meta: { 'test/metadata': true }, protocolVersion: 'future', capabilities: {}, clientInfo: { name: 'untrusted label', version: '1' } })).toMatchObject({ result: { protocolVersion: '2025-06-18' } });
    expect(await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(await rpc(3, 'tools/list')).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'notes_patch', outputSchema: expect.any(Object) })]) } });
    expect(await rpc(4, 'tools/list', { cursor: 'bad' })).toMatchObject({ error: { code: -32602 } });
    expect(await rpc(40, 'tools/list', { _meta: {} })).toMatchObject({ result: { tools: expect.any(Array) } });
    expect(await rpc(41, 'ping', { execute: 'arbitrary' })).toMatchObject({ error: { code: -32602 } });
    expect(await rpc(5, 'tools/call', { name: 'arbitrary_sql', arguments: {} })).toMatchObject({ error: { code: -32602 } });
    expect(await rpc(42, 'tools/call', { name: 'scope_get' })).toMatchObject({ result: { isError: false } });
    expect(await rpc(43, 'tools/call', { name: 'notes_save' })).toMatchObject({ result: { structuredContent: { error: { code: 'invalid_arguments' } } } });
    c.grant(null);
    expect(await rpc(6, 'tools/call', { name: 'notes_list', arguments: { projectId: null } })).toMatchObject({ result: { isError: true, structuredContent: { error: { code: 'permission_denied' }, data: {} } } });
    expect(await mcp.handle({ malformed: true })).toMatchObject({ error: { code: -32600 } });
  });
});
