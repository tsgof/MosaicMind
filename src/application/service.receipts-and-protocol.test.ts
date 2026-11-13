import { describe,expect,it,vi } from 'vitest';
import { setup } from './service.fixtures';




import { markdownContent } from '../domain/noteContent';



import { createApplicationService,type Grant } from './service';


import { validateSourcePatches } from './markdownPatch';

import { createMcpSession } from './mcp';





describe('typed application / MCP boundaries', () => {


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
