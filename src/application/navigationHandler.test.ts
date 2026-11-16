import { expect, it } from 'vitest';
import { createWorkspaceStore } from '../state/workspace';
import { markdownContent } from '../domain/noteContent';
import { MemoryOrganization } from '../test/memoryOrganization';
import { MemoryNavigationRepository } from '../repositories/navigationRepository';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { navigationHandler, trustedNavigationGrant } from './navigationHandler';
import { createMcpSession } from './mcp';
import { createNavigationTool } from './navigationTool';
import type { NoteDraft } from '../domain/notes';

async function setup() {
  const note = { id: crypto.randomUUID(), projectId: null, title: '合成', content: markdownContent('前言。\n\n目标 🧩。'), revision: 1,
    plainText: '', excerpt: '', createdAt: '', updatedAt: '', deletedAt: null };
  class Repo extends MemoryOrganization {
    records = new Map([[note.id, note]]);
    navigation = new MemoryNavigationRepository();
    async get() { return note; }
    override async find() { return note; }
    async list() { return [note]; }
    async create(draft: NoteDraft) { return { ...note, ...draft }; }
    async save(_id: string, draft: NoteDraft) { return { ...note, ...draft, revision: 2 }; }
    async setDeleted() { return note; }
  }
  const store = createWorkspaceStore(new Repo(), 60000); await store.getState().openNote(note.id);
  const handler = navigationHandler(store), grant = trustedNavigationGrant(store);
  let activeGrant: typeof grant | null = grant, located = '';
  const publish = () => {
    const content = store.getState().session!.draft.content;
    if (content.format !== 'markdown') throw Error('Markdown fixture required');
    return handler.publish(analyzeMarkdown(content.source).derived!, entry => { located = entry.text; return true; });
  };
  publish();
  const run = (a: unknown, signal?: AbortSignal) => handler.run(a, () => activeGrant, signal);
  return { store, handler, run, publish, grant, revoke: () => { activeGrant = null; }, located: () => located };
}
it('uses one scoped handler for query, locate, create, rename, delete, stale guards and original-ID retry', async () => {
  const c = await setup();
  try {
    const q = await c.run({ action: 'query' }); expect(q.state).toBe('ok');
    const create = { action: 'create', snapshot: q.snapshot, operationId: crypto.randomUUID(), id: crypto.randomUUID(), entryId: q.entries[1]!.id, label: '目标' };
    const added = await c.run(create); expect(added.state).toBe('committed');
    expect((await c.run(create)).receipt).toEqual(added.receipt);
    const bookmark = added.bookmarks[0]!.bookmark;
    expect((await c.run({ action: 'locate', snapshot: q.snapshot, entryId: q.entries[1]!.id })).state).toBe('located'); expect(c.located()).toBe('目标 🧩。');
    expect((await c.run({ ...create, label: '篡改同一操作' })).error?.code).toBe('idempotency_conflict');
    const renamed = await c.run({ action: 'update', snapshot: q.snapshot, operationId: crypto.randomUUID(), id: bookmark.id, expectedVersion: 1, label: '改名' });
    expect(renamed.bookmarks[0]!.bookmark).toMatchObject({ label: '改名', version: 2 });
    c.store.getState().edit({ ...c.store.getState().draft!, content: markdownContent('插入。\n\n前言。\n\n目标 🧩。') }); c.publish();
    expect((await c.run({ action: 'locate', snapshot: q.snapshot, entryId: q.entries[1]!.id })).error?.code).toBe('conflict');
    expect((await c.run(create)).state).toBe('committed');
    const next = await c.run({ action: 'query' }); expect(next.bookmarks[0]!.status).toBe('valid');
    expect((await c.run({ action: 'delete', snapshot: next.snapshot, operationId: crypto.randomUUID(), id: bookmark.id, expectedVersion: 1 })).error?.code).toBe('conflict');
    expect((await c.run({ action: 'delete', snapshot: next.snapshot, operationId: crypto.randomUUID(), id: bookmark.id, expectedVersion: 2 })).bookmarks).toEqual([]);
  } finally { c.store.getState().dispose(); }
});
it('recovers the original receipt after a lost write response without duplicating metadata', async () => {
  const c = await setup();
  try {
    const repository = c.store.getState().navigationRepository!, original = repository.mutate.bind(repository);
    let loseResponse = true;
    repository.mutate = async request => { const receipt = await original(request); if (loseResponse) { loseResponse = false; throw Error('synthetic response lost after commit'); } return receipt; };
    const q = await c.run({ action: 'query' }), create = { action: 'create', snapshot: q.snapshot, operationId: crypto.randomUUID(), id: crypto.randomUUID(), entryId: q.entries[1]!.id, label: '不重复' };
    expect((await c.run(create)).state).toBe('unknown');
    expect((await c.run(create)).receipt).toMatchObject({ id: create.id, version: 1 });
    expect((await c.run({ action: 'query' })).bookmarks).toHaveLength(1);
  } finally { c.store.getState().dispose(); }
});
it('releases settled in-memory intents while durable receipts remain retryable', async () => {
  const c = await setup();
  try {
    const q = await c.run({ action: 'query' });
    const create = { action: 'create', snapshot: q.snapshot, operationId: crypto.randomUUID(), id: crypto.randomUUID(), entryId: q.entries[1]!.id, label: '持续编辑' };
    const first = await c.run(create);
    for (let version = 1; version <= 260; version++) expect((await c.run({ action: 'update', snapshot: q.snapshot, operationId: crypto.randomUUID(), id: create.id, expectedVersion: version, label: `名称 ${version}` })).state).toBe('committed');
    expect((await c.run(create)).receipt).toEqual(first.receipt);
    expect((await c.run({ action: 'query' })).bookmarks[0]!.bookmark.version).toBe(261);
  } finally { c.store.getState().dispose(); }
});
it('does not disclose or locate outside scope, after revocation or cancellation; MCP discovers a separate envelope', async () => {
  const c = await setup();
  try {
    const denied = await c.handler.run({ action: 'query' }, () => ({ ...c.grant, objects: [] })); expect(denied.error?.code).toBe('permission_denied'); expect(denied.entries).toEqual([]);
    const abort = new AbortController(); abort.abort(); expect((await c.run({ action: 'query' }, abort.signal)).state).toBe('cancelled');
    const session = createMcpSession({ run: async () => { throw Error('not a v1 command'); } }, { navigation: createNavigationTool(c.store, () => c.grant) });
    await session.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic', version: '1' } } });
    await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const discovery = await session.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    expect(discovery).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'markdown_navigation_v1', inputSchema: expect.objectContaining({ type: 'object' }) })]) } });
    const response = await session.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'markdown_navigation_v1', arguments: { action: 'query' } } });
    expect(response).toMatchObject({ result: { structuredContent: { version: 1, state: 'ok', entries: [{ text: '前言。' }, { text: '目标 🧩。' }] } } });
    c.revoke(); expect((await c.run({ action: 'query' })).error?.code).toBe('permission_denied');
    session.dispose();
  } finally { c.store.getState().dispose(); }
});
