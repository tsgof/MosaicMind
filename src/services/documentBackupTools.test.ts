import { describe, expect, it, vi } from 'vitest';
import { createDocumentBackup } from './documentBackup';
import { createDocumentBackupTools, createDocumentBackupToolsV2, type BackupAuthorization } from './documentBackupTools';
import { backupSummarySchema, type DocumentBackupPort } from '../domain/documentBackup';

function fixture() {
  const port: DocumentBackupPort = {
    begin: vi.fn(async id => backupSummarySchema.parse({ id, phase: 'checking', format: 'v3', createdAt: '2026-10-27T00:00:00.000Z', mindmaps: 1, mindmapHistory: 3, backgrounds: 4, notes: 0, history: 0, resources: 0, trash: 0, bytes: 400, records: 0, external: 0, legacy: false, packageHash: '', mapping: {}, result: null })),
    record: vi.fn(), check: vi.fn(), finish: vi.fn(),
    confirm: vi.fn(async id => ({ id, phase: 'restored', result: { committed: true, notes: 0 } })),
    inspect: vi.fn(async () => []), cancel: vi.fn(), release: vi.fn(),
  };
  const store = createDocumentBackup(port);
  const auth: BackupAuthorization = { scopes: [], confirmedRestoreIds: [] };
  return { port, store, auth, tools: createDocumentBackupTools(store, () => auth) };
}
describe('shared backup MCP application adapter', () => {
  it('keeps the original v1 descriptor free of whiteboard fields and routes v4 through v2 only', async () => {
    const { store, port, auth, tools } = fixture(); auth.scopes = ['backup:read', 'backup:restore', 'backup:create'];
    const descriptor = await tools.handle('tools/list');
    expect(JSON.stringify(descriptor)).not.toContain('"whiteboards"'); expect(JSON.stringify(descriptor)).not.toContain('"whiteboardHistory"');
    store.setState({ formatVersion: 4 });
    expect(await tools.run({ action: 'start', mode: 'create' })).toMatchObject({ version: 1, summary: null, error: { code: 'failed' } }); expect(port.begin).not.toHaveBeenCalled();
    const v2 = createDocumentBackupToolsV2(store, () => auth);
    await v2.run({ action: 'start', mode: 'restore' }); await vi.waitFor(() => expect(store.getState().phase).toBe('ready'));
    store.setState({ summary: { ...store.getState().summary!, format: 'v4', whiteboards: 2, whiteboardHistory: 5 } });
    expect(await v2.run({ action: 'status' })).toMatchObject({ version: 2, summary: { whiteboards: 2, whiteboardHistory: 5 }, error: null });
    expect(await tools.run({ action: 'status' })).toMatchObject({ version: 1, summary: null, restores: [], error: { code: 'failed' } });
  });
  it('discovers strict versioned schemas and denies access without leaking active tasks', async () => {
    const { store, tools } = fixture();
    store.setState({ id: crypto.randomUUID(), phase: 'unknown' });
    expect(await tools.handle('tools/list')).toMatchObject({ tools: [{ name: 'workspace_backup', inputSchema: { oneOf: expect.any(Array) }, outputSchema: { type: 'object' } }] });
    for (const args of [{ action: 'status' }, { action: 'status', unknown: true }, { action: 'start', mode: 'restore' }]) {
      expect(await tools.run(args)).toMatchObject({ operationId: null, summary: null, restores: [], error: { code: 'permission_denied' } });
    }
  });
  it('shares UI progress, requires confirmation for the fixed ID, and retries the original unknown task', async () => {
    const { port, store, auth, tools } = fixture();
    auth.scopes = ['backup:read', 'backup:restore'];
    const started = await tools.run({ action: 'start', mode: 'restore' });
    const id = started.operationId!;
    await vi.waitFor(() => expect(store.getState().phase).toBe('ready'));
    expect(await tools.run({ action: 'status' })).toMatchObject({ operationId: id, summary: { mindmaps: 1, mindmapHistory: 3, backgrounds: 4 }, pendingConfirmation: true });
    expect(await tools.run({ action: 'confirm', operationId: id })).toMatchObject({ error: { code: 'confirmation_required' } });
    expect(port.confirm).not.toHaveBeenCalled();
    auth.confirmedRestoreIds = [id];
    vi.mocked(port.confirm).mockRejectedValueOnce(new Error('response lost'));
    vi.mocked(port.inspect).mockResolvedValueOnce([{ id, phase: 'unknown' }]);
    await tools.run({ action: 'confirm', operationId: id });
    await vi.waitFor(() => expect(store.getState().phase).toBe('unknown'));
    expect(await tools.run({ action: 'start', mode: 'restore' })).toMatchObject({ error: { code: 'unresolved' } });
    expect(await tools.run({ action: 'release', operationId: id })).toMatchObject({ error: { code: 'unresolved' } });
    expect(await tools.run({ action: 'retry', operationId: crypto.randomUUID() })).toMatchObject({ error: { code: 'operation_mismatch' } });
    vi.mocked(port.inspect).mockResolvedValueOnce([{ id, phase: 'uncommitted' }]);
    await tools.run({ action: 'retry', operationId: id });
    await vi.waitFor(() => expect(store.getState().phase).toBe('restored'));
    expect(port.confirm).toHaveBeenCalledTimes(2);
    expect(vi.mocked(port.confirm).mock.calls.every(([value]) => value === id)).toBe(true);
    expect(port.begin).toHaveBeenCalledTimes(1);
  });
  it('cancels through the same store, rejects unknown fields and provides structured MCP results', async () => {
    const { auth, tools, store, port } = fixture();
    auth.scopes = ['backup:read', 'backup:restore'];
    await tools.run({ action: 'start', mode: 'restore' });
    await vi.waitFor(() => expect(store.getState().phase).toBe('ready'));
    const id = store.getState().id!;
    expect(await tools.run({ action: 'status', extra: true })).toMatchObject({ error: { code: 'invalid_arguments' } });
    const result = await tools.handle('tools/call', { name: 'workspace_backup', arguments: { action: 'cancel', operationId: id } });
    expect(result).toMatchObject({ structuredContent: { operationId: id, phase: 'cancelled' }, isError: false });
    expect(port.cancel).toHaveBeenCalledWith(id);
  });
});
