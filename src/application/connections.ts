import { readingPresetTool } from './markdownReadingPresetTool';
import { imageThemeTool } from './imageThemeTool';
import { createNavigationTool, navigationTool } from './navigationTool';
import { createWhiteboardTool, type BoardGrant } from '../whiteboard/tool';
import type { WhiteboardWorkspace } from '../whiteboard/workspace';
import type { PrincipalProfile, OperationCapacity } from './operationRepository';
import type { MindmapWorkspace } from '../mindmap/workspace';
import { createStore } from 'zustand/vanilla';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { NoteRepository } from '../repositories/noteRepository';
import type { WorkspaceStore } from '../state/workspace';
import { createApplicationService, type Grant } from './service';
import { createMcpSession } from './mcp';
import { id, requests, type Action, type ApplicationResult } from './contracts';
import { markdownFormatTool } from './markdownFormatTool';
import { markdownColorTool } from './markdownColorTool';
import { markdownBackdropTool } from './markdownBackdropTool';
import { markdownReadingPlateTool } from './markdownReadingPlateTool';
import { markdownTextHaloTool } from './markdownTextHaloTool';
import { markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';
import { markdownReadingEnhancementV3 } from './markdownReadingEnhancementV3';
import { markdownGlassClarityTool } from './markdownGlassClarityTool';
import { markdownCodeAppearanceTool } from './markdownCodeAppearanceTool';

interface Client { whiteboards?: BoardGrant | undefined; textAppearance?: boolean; codeAppearance?: boolean; backdrop?: boolean; disconnectReason?: string; identity?: { exe: string | null; startTime: number | null; signature: 'unavailable' }; id: string; pid: number; connected: boolean; grant: Grant | null }
interface Audit { clientId: string; action: string; operationId: string | null; state: string; time: string }
interface State {
  enabled: boolean; config: { command: string; args: string[]; endpoint: string } | null;
  clients: Client[]; audit: Audit[]; error: string | null;
  confirmations: { clientId: string; operationId: string; noteId: string; title: string; expires: number }[];
  exports: { clientId: string; operationId: string; object: NonNullable<ApplicationResult['object']>; title: string; revision: number; preview: string }[];
  principals: string[]; profiles: PrincipalProfile[]; capacity: OperationCapacity | null; maintaining: boolean;
  tasks: { clientId: string; operationId: string; state: string; noteId: string | null; object?: ApplicationResult['object'] }[];
  taskCursors: Record<string, string | null>;
}
export function createConnections(repository: NoteRepository, workspace: WorkspaceStore, maps?: MindmapWorkspace, boards?: WhiteboardWorkspace) {
  let navigation: ((kind: 'note' | 'mindmap') => void) | undefined;
  const store = createStore<State>(() => ({ enabled: false, config: null, clients: [], audit: [], error: null, confirmations: [], principals: [], profiles: [], capacity: null, maintaining: false, exports: [], tasks: [], taskCursors: {} }));
  const sessions = new Map<string, ReturnType<typeof createMcpSession>>();
  const boardTools = new Map<string, ReturnType<typeof createWhiteboardTool>>();
  const services = new Map<string, ReturnType<typeof createApplicationService>>();
  const syncConfirmations = () => store.setState({ exports: [...services].flatMap(([clientId, service]) => service.pendingExports().map(p => ({ ...p, clientId }))), confirmations: [...services].flatMap(([clientId, service]) => service.pendingConfirmations().map(p => ({ ...p, clientId }))) });
  const stops: UnlistenFn[] = [];
  let changing = false;
  const revoke = (clientId: string) => {
    boardTools.get(clientId)?.clear();
    void invoke('external_connections_authorize', { clientId, authorized: false }).catch(() => undefined);
    store.setState(s => ({ clients: s.clients.map(c => c.id === clientId ? { ...c, grant: null, whiteboards: undefined, backdrop: false, textAppearance: false, codeAppearance: false } : c), tasks: s.tasks.filter(t => t.clientId !== clientId), taskCursors: { ...s.taskCursors, [clientId]: null }, exports: s.exports.filter(t => t.clientId !== clientId), confirmations: s.confirmations.filter(t => t.clientId !== clientId) }));
  };
  const initialize = async () => {
    store.setState({ principals: await repository.operations?.principals() ?? [] });
    try { store.setState({ profiles: await repository.operations?.profiles() ?? [] }); } catch { store.setState({ error: '主体显示信息未能加载；原授权仍须明确选择。' }); }
    stops.push(await listen<{ kind: string; clientId: string; pid: number; identity?: Client['identity']; reason?: string }>('external-connection', event => {
      const { kind, clientId, pid, identity, reason } = event.payload;
      if (kind === 'disconnected') {
        revoke(clientId); boardTools.delete(clientId); sessions.get(clientId)?.dispose(); sessions.delete(clientId); services.delete(clientId); syncConfirmations();
        store.setState(s => ({ clients: s.clients.map(c => c.id === clientId ? { ...c, connected: false, disconnectReason: reason === 'writer_unavailable' ? '客户端未及时读取或写入失败；领域写入可能已完成，请重新授权后查询原 operationId。' : reason === 'response_queue_unavailable' ? '响应队列超时或关闭；请重新授权后查询原 operationId。' : reason === 'application_stopped' ? '应用停止或重新加载，原许可已撤销。' : '传输已结束，原许可已撤销。' } : c) }));
      } else {
        // Identity comes from the native pipe, not clientInfo or model-provided tool parameters.
        const service = createApplicationService(repository, workspace, () => store.getState().enabled ? store.getState().clients.find(c => c.id === clientId && c.connected)?.grant ?? null : null, maps, kind => navigation?.(kind));
        services.set(clientId, service);
        const boardTool = boards ? createWhiteboardTool(boards, () => {
          const client = store.getState().clients.find(c => c.id === clientId && c.connected);
          return store.getState().enabled ? client?.whiteboards ?? null : null;
        }) : undefined;
        if (boardTool) boardTools.set(clientId, boardTool);
        sessions.set(clientId, createMcpSession(service, { navigation: createNavigationTool(workspace, () => store.getState().enabled ? store.getState().clients.find(c => c.id === clientId && c.connected)?.grant ?? null : null), ...(boardTool ? { whiteboards: boardTool } : {}), markdownFormatting: true, backdrop: { authorize: () => {
          const client = store.getState().clients.find(c => c.id === clientId && c.connected);
          return store.getState().enabled && client?.backdrop && client.grant?.principalId && client.grant.generation ? { principalId: client.grant.principalId, generation: client.grant.generation } : null;
        } }, textAppearance: { authorize: () => {
          const client = store.getState().clients.find(c => c.id === clientId && c.connected);
          return store.getState().enabled && client?.textAppearance && client.grant?.principalId && client.grant.generation ? { principalId: client.grant.principalId, generation: client.grant.generation } : null;
        } }, codeAppearance: { authorize: () => {
          const client = store.getState().clients.find(c => c.id === clientId && c.connected);
          return store.getState().enabled && client?.codeAppearance && client.grant?.principalId && client.grant.generation ? { principalId: client.grant.principalId, generation: client.grant.generation } : null;
        } } }));
        store.setState(s => ({ clients: [...s.clients.filter(c => c.connected).slice(-7), { id: clientId, pid, ...(identity ? { identity } : {}), connected: true, grant: null }] }));
      }
    }));
    stops.push(await listen<{ clientId: string; requestId: string; payload: unknown }>('external-request', event => {
      const { clientId, requestId, payload } = event.payload;
      const session = sessions.get(clientId);
      void (async () => {
        const response = session ? await session.handle(payload) : { jsonrpc: '2.0', id: payload && typeof payload === 'object' && 'id' in payload && (typeof payload.id === 'string' || typeof payload.id === 'number') ? payload.id : null, error: { code: -32603, message: 'Application session unavailable; query original operationId after reconnecting' } };
        if (requestId !== 'notification') await invoke('external_connections_reply', { requestId, payload: response });
        syncConfirmations();
        // Audit metadata only: never record tool arguments, text, paths, tokens or raw outputs.
        if (response && typeof response === 'object' && 'result' in response) {
          const result = response.result;
          if (result && typeof result === 'object' && 'structuredContent' in result) {
            const output = result.structuredContent as { state: string; operationId: string | null };
            const params = payload && typeof payload === 'object' && 'params' in payload ? payload.params : null;
            const action = params && typeof params === 'object' && 'name' in params ? typeof params.name === 'string' && (Object.hasOwn(requests, params.name) || [navigationTool.name, markdownFormatTool.name, markdownColorTool.name, markdownBackdropTool.name, markdownReadingPlateTool.name, markdownTextHaloTool.name, markdownReadingEnhancementTool.name, markdownReadingEnhancementV3.name, markdownGlassClarityTool.name, imageThemeTool.name, readingPresetTool.name, markdownCodeAppearanceTool.name].some(name => name === params.name)) ? params.name : 'unknown' : 'unknown';
            store.setState(s => ({ audit: [...s.audit.slice(-99), { clientId, action, operationId: output.operationId, state: output.state, time: new Date().toISOString() }] }));
          }
        }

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
    store.setState(s => ({ enabled: false, clients: s.clients.map(c => ({ ...c, grant: null, whiteboards: undefined, backdrop: false, textAppearance: false, codeAppearance: false })), tasks: [], taskCursors: {}, confirmations: [], exports: [] }));
    for (const session of sessions.values()) session.dispose();
    sessions.clear(); services.clear(); for (const tool of boardTools.values()) tool.clear(); boardTools.clear();
    try { await invoke('external_connections_stop'); store.setState({ config: null, error: null }); }
    catch { store.setState({ error: '原生连接停止未核实；新业务操作已经禁止，可重试停止。' }); }
    finally { changing = false; }
  };
  const grant = (clientId: string, projectId: string | null, editable: boolean, draft: boolean,
    options?: { principalId: string; principalLabel?: string; objects: readonly string[] | 'all'; actions: readonly Action[]; whiteboards?: Pick<BoardGrant, 'objects' | 'actions'>; mindmaps?: Grant['mindmaps']; backdrop?: boolean; textAppearance?: boolean; codeAppearance?: boolean }) => {
    if (!store.getState().enabled) return;
    if (options && (options.principalId && !store.getState().principals.includes(options.principalId) || options.objects !== 'all' && (options.objects.length > 256 || !options.objects.every(v => id.safeParse(v).success)) || options.mindmaps && options.mindmaps.objects !== 'all' && (options.mindmaps.objects.length > 256 || !options.mindmaps.objects.every(v => id.safeParse(v).success)))) {
      store.setState({ error: '恢复主体或对象 ID 无效，未授权' }); return;
    }
    const principalId = options?.principalId || crypto.randomUUID();
    store.setState(s => ({ clients: s.clients.map(c => c.id === clientId && c.connected ? { ...c, ...(options?.whiteboards ? { whiteboards: { ...options.whiteboards, principalId, generation: crypto.randomUUID(), projectId } } : { whiteboards: undefined }), backdrop: options?.backdrop === true, textAppearance: options?.textAppearance === true, codeAppearance: options?.codeAppearance === true, grant: { clientId, principalId, generation: crypto.randomUUID(), projectId, ...(options?.mindmaps ? { mindmaps: options.mindmaps } : {}), objects: options?.objects ?? 'all',
      actions: options?.actions ?? ['read', ...(editable ? ['navigate', 'create', 'edit', 'save'] as const : []), ...(draft ? ['draft_read'] as const : [])] } } : c),
      principals: [...new Set([...s.principals, principalId])], tasks: s.tasks.filter(t => t.clientId !== clientId), taskCursors: { ...s.taskCursors, [clientId]: null } }));
    void invoke('external_connections_authorize', { clientId, authorized: true }).catch(() => { revoke(clientId); store.setState({ error: '原生连接授权失败，已撤销；请重试' }); });
    const label = options?.principalId ? store.getState().profiles.find(p => p.principalId === principalId)?.label ?? '恢复主体' : options?.principalLabel?.trim().slice(0, 100) || `本地主体 ${new Date().toLocaleString()}`;
    void repository.operations?.rememberPrincipal(principalId, label).then(async () => store.setState({ profiles: await repository.operations!.profiles() })).catch(() => store.setState({ error: '主体名称未能持久保存；请保留主体 ID。' }));
    void observe(clientId);
  };
  const observe = async (clientId: string, more = false) => {
    try { await observePage(clientId, more); }
    catch { store.setState({ error: '原任务列表未能读取；已保留当前列表和游标，请重试查询。' }); }
  };
  const observePage = async (clientId: string, more = false) => {
    const client = store.getState().clients.find(c => c.id === clientId), service = services.get(clientId);
    if (!client?.grant || !service) return;
    const after = more ? store.getState().taskCursors[clientId] : null;
    if (more && !after) return;
    const result = await service.run('operations_list', { projectId: client.grant.projectId, after: after ?? null });
    if (store.getState().clients.find(c => c.id === clientId)?.grant !== client.grant) return;
    if (result.error) { store.setState({ error: result.error.message }); return; }
    store.setState(s => {
      const incoming = (result.data.operations ?? []).map(t => ({ ...t, clientId }));
      const keys = new Set(incoming.map(t => t.operationId));
      return { error: null, tasks: [...s.tasks.filter(t => t.clientId !== clientId || more && !keys.has(t.operationId)), ...incoming],
        taskCursors: { ...s.taskCursors, [clientId]: result.data.nextOperation ?? null } };
    });
    for (const t of result.data.operations ?? []) if (t.state === 'awaiting_user') await service.run('operations_get', { projectId: client.grant.projectId, operationId: t.operationId });
    syncConfirmations();
  };
  const task = async (clientId: string, operationId: string, action: 'get' | 'retry' | 'cancel') => {
    const client = store.getState().clients.find(c => c.id === clientId), service = services.get(clientId);
    if (!client?.grant || !service) return;
    try {
      const result = await (action === 'retry' ? service.retry(client.grant.projectId, operationId) : action === 'cancel' ? service.cancel(client.grant.projectId, operationId) : service.run('operations_get', { projectId: client.grant.projectId, operationId }));
      if (result.error) store.setState({ error: result.error.message });
      await observe(clientId);
    } catch { store.setState({ error: '原任务结果尚未核实，请保留操作 ID 后重试查询。' }); }
  };
  const confirm = async (clientId: string, operationId: string, approve: boolean) => {
    try {
      const result = await services.get(clientId)?.confirm(operationId, approve);
      if (result?.error) store.setState({ error: result.error.message });
      await observe(clientId);
    }
    catch { store.setState({ error: '原确认操作结果未核实，请保留原 operationId 并查询。' }); }
    finally { syncConfirmations(); }
  };
  const confirmExport = async (clientId: string, operationId: string) => {
    try { const r = await services.get(clientId)?.confirmExport(operationId); if (r?.error) store.setState({ error: r.error.message }); await observe(clientId); }
    catch { store.setState({ error: '文件发布未核实，请保留原任务。' }); }
  };
  const capacity = async (clientId: string, maintain = false) => {
    const client = store.getState().clients.find(c => c.id === clientId), service = services.get(clientId);
    if (!client?.grant || !service || store.getState().maintaining) return;
    store.setState({ maintaining: true });
    try {
      const result = await service.run(maintain ? 'operations_maintain' : 'operations_capacity', { projectId: client.grant.projectId });
      if (store.getState().clients.find(c => c.id === clientId)?.grant !== client.grant) return;
      store.setState({ error: result.error?.message ?? null, ...(result.data.capacity ? { capacity: result.data.capacity } : {}) });
    } catch { store.setState({ error: '容量查询或维护未核实；可以安全重试，原身份与回执保留。' }); }
    finally { store.setState({ maintaining: false }); }
  };
  const dispose = () => { for (const stop of stops) stop(); stops.length = 0; for (const session of sessions.values()) session.dispose(); sessions.clear(); services.clear(); void disable(); };
  return { boardTools, setNavigation: (handler: typeof navigation) => { navigation = handler; }, store, initialize, enable, disable, grant, revoke, confirm, confirmExport, observe, capacity, task, dispose };
}
export type Connections = ReturnType<typeof createConnections>;
