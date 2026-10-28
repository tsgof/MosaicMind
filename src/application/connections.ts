import { createStore } from 'zustand/vanilla';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { createApplicationService, type Grant } from './service';
import { createMcpSession } from './mcp';

interface Client { id: string; pid: number; connected: boolean; grant: Grant | null }
interface Audit { clientId: string; action: string; operationId: string | null; state: string; time: string }
interface State {
  enabled: boolean; config: { command: string; args: string[]; endpoint: string } | null;
  clients: Client[]; audit: Audit[]; error: string | null;
  confirmations: { clientId: string; operationId: string; noteId: string; title: string; expires: number }[];
}
export function createConnections(repository: NoteRepository, workspace: WorkspaceStore) {
  const store = createStore<State>(() => ({ enabled: false, config: null, clients: [], audit: [], error: null, confirmations: [] }));
  const sessions = new Map<string, ReturnType<typeof createMcpSession>>();
  const services = new Map<string, ReturnType<typeof createApplicationService>>();
  const syncConfirmations = () => store.setState({ confirmations: [...services].flatMap(([clientId, service]) => service.pendingConfirmations().map(p => ({ ...p, clientId }))) });
  const stops: UnlistenFn[] = [];
  let changing = false;
  const revoke = (clientId: string) => store.setState(s => ({ clients: s.clients.map(c => c.id === clientId ? { ...c, grant: null } : c) }));
  const initialize = async () => {
    stops.push(await listen<{ kind: string; clientId: string; pid: number }>('external-connection', event => {
      const { kind, clientId, pid } = event.payload;
      if (kind === 'disconnected') {
        revoke(clientId); sessions.delete(clientId); services.delete(clientId); syncConfirmations();
        store.setState(s => ({ clients: s.clients.map(c => c.id === clientId ? { ...c, connected: false } : c) }));
      } else {
        // Identity comes from the native pipe, not clientInfo or model-provided tool parameters.
        const service = createApplicationService(repository, workspace, () => store.getState().enabled ? store.getState().clients.find(c => c.id === clientId && c.connected)?.grant ?? null : null);
        services.set(clientId, service);
        sessions.set(clientId, createMcpSession(service));
        store.setState(s => ({ clients: [...s.clients.filter(c => c.connected).slice(-7), { id: clientId, pid, connected: true, grant: null }] }));
      }
    }));
    stops.push(await listen<{ clientId: string; requestId: string; payload: unknown }>('external-request', event => {
      const { clientId, requestId, payload } = event.payload;
      const session = sessions.get(clientId);
      void (async () => {
        const response = await session?.handle(payload) ?? null;
        syncConfirmations();
        // Audit metadata only: never record tool arguments, text, paths, tokens or raw outputs.
        if (response && typeof response === 'object' && 'result' in response) {
          const result = response.result;
          if (result && typeof result === 'object' && 'structuredContent' in result) {
            const output = result.structuredContent as { state: string; operationId: string | null };
            const params = payload && typeof payload === 'object' && 'params' in payload ? payload.params : null;
            const action = params && typeof params === 'object' && 'name' in params ? String(params.name).slice(0, 128) : 'unknown';
            store.setState(s => ({ audit: [...s.audit.slice(-99), { clientId, action, operationId: output.operationId, state: output.state, time: new Date().toISOString() }] }));
          }
        }
        await invoke('external_connections_reply', { requestId, payload: response });
      })().catch(() => store.setState({ error: '连接请求未能返回；持久写入可能已完成，请核实原 operationId。' }));
    }));
  };
  const enable = async () => {
    if (changing || store.getState().enabled) return;
    changing = true;
    try {
      const config = await invoke<NonNullable<State['config']>>('external_connections_start');
      store.setState({ enabled: true, config, error: null });
    } catch { store.setState({ error: '无法启用本地连接；请重试或检查应用实例。' }); }
    finally { changing = false; }
  };
  const disable = async () => {
    if (changing) return;
    changing = true;
    // Revocation is immediate even if the native stop fails.
    store.setState(s => ({ enabled: false, clients: s.clients.map(c => ({ ...c, grant: null })) }));
    try { await invoke('external_connections_stop'); store.setState({ config: null, error: null }); }
    catch { store.setState({ error: '原生连接停止未核实；新业务操作已经禁止，可重试停止。' }); }
    finally { changing = false; }
  };
  const grant = (clientId: string, projectId: string | null, editable: boolean, draft: boolean) => {
    if (!store.getState().enabled) return;
    store.setState(s => ({ clients: s.clients.map(c => c.id === clientId && c.connected ? { ...c, grant: { clientId, projectId, objects: 'all',
      actions: ['read', ...(editable ? ['navigate', 'create', 'edit', 'save'] as const : []), ...(draft ? ['draft_read'] as const : [])] } } : c) }));
  };
  const confirm = async (clientId: string, operationId: string, approve: boolean) => {
    try { await services.get(clientId)?.confirm(operationId, approve); }
    catch { store.setState({ error: '原确认操作结果未核实，请保留原 operationId 并查询。' }); }
    finally { syncConfirmations(); }
  };
  const dispose = () => { for (const stop of stops) stop(); stops.length = 0; sessions.clear(); services.clear(); void disable(); };
  return { store, initialize, enable, disable, grant, revoke, confirm, dispose };
}
export type Connections = ReturnType<typeof createConnections>;
