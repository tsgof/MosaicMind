import { expect, it, vi } from 'vitest';
import { SqliteNoteRepository, type SqlClient } from '../repositories/sqliteNoteRepository';
import { createWorkspaceStore } from '../state/workspace';
import { createConnections } from './connections';

const native = vi.hoisted(() => ({ invoke: vi.fn(), listeners: new Map<string, (event: { payload: { kind: string; clientId: string; pid: number; reason?: string } }) => void>() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async (name: string, handler: (event: { payload: { kind: string; clientId: string; pid: number; reason?: string } }) => void) => {
  native.listeners.set(name, handler); return () => native.listeners.delete(name);
}) }));

it('task query failure retains the visible page and cursor, and successful retry clears the error', async () => {
  native.invoke.mockResolvedValue({ command: 'isolated.exe', args: [], endpoint: 'isolated' });
  const db: SqlClient = { select: async () => { throw Error('unexpected SQL'); }, execute: async () => ({ rowsAffected: 0 }) };
  const repository = new SqliteNoteRepository(db);
  vi.spyOn(repository.operations, 'principals').mockResolvedValue([]);
  const pages = vi.spyOn(repository.operations, 'list').mockResolvedValue([]);
  const connections = createConnections(repository, createWorkspaceStore(repository));
  await connections.initialize(); await connections.enable();
  native.listeners.get('external-connection')!({ payload: { kind: 'connected', clientId: 'client', pid: 123 } });
  connections.grant('client', null, false, false);
  await vi.waitFor(() => expect(pages).toHaveBeenCalled());
  await connections.observe('client');
  const task = { clientId: 'client', operationId: crypto.randomUUID(), state: 'unknown', noteId: null };
  connections.store.setState({ tasks: [task], taskCursors: { client: task.operationId } });
  pages.mockRejectedValueOnce(Error('query unavailable'));
  await connections.observe('client', true);
  expect(connections.store.getState().error).toBeTruthy();
  expect(connections.store.getState().tasks).toEqual([task]);
  expect(connections.store.getState().taskCursors.client).toBe(task.operationId);
  await connections.observe('client');
  expect(connections.store.getState().error).toBeNull();
  expect(connections.store.getState().tasks).toEqual([]);
  expect(connections.store.getState().taskCursors.client).toBeNull();
  native.listeners.get('external-connection')!({ payload: { kind: 'disconnected', clientId: 'client', pid: 123, reason: 'writer_unavailable' } });
  expect(connections.store.getState().clients[0]).toMatchObject({ connected: false, grant: null });
  expect(connections.store.getState().clients[0]?.disconnectReason).toContain('领域写入可能已完成');
  expect(connections.store.getState().tasks).toEqual([]);
  connections.dispose();
});
