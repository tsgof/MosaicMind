import { invoke } from '@tauri-apps/api/core';
import { createStore } from 'zustand/vanilla';
import { preparedResourceSchema, RESOURCE_LIMITS, type PreparedResource, type ResourceBackend, type ResourceReceipt, type ResourceRequest } from '../domain/documentResources';

export interface SelectedResource { token: string; name: string; size: number; error?: string | undefined; file?: File }
export interface ResourceFiles {
  select(): Promise<SelectedResource[]>;
  prepare(item: SelectedResource, id: string, progress: (bytes: number) => void, cancelled: () => boolean): Promise<PreparedResource>;
  verify(noteId: string, id: string): Promise<void>;
  inspect(id: string, name: string): Promise<PreparedResource | null>;
  discard(id: string): Promise<void>;
  release?(ids: string[], tokens: string[]): Promise<void>;
}
export const nativeResourceFiles: ResourceFiles = {
  select: () => invoke('select_document_resources'),
  prepare: async (item, id, progress, cancelled) => {
    if (!item.file) return preparedResourceSchema.parse(await invoke('prepare_selected_resource', { token: item.token, id, name: item.name }));
    const complete = await invoke<boolean>('begin_document_resource', { id, size: item.size });
    if (!complete) {
      // Check size before File.slice/arrayBuffer and bound every IPC payload.
      for (let start = 0; start < item.size; start += 64 * 1024) {
        if (cancelled()) throw new Error('已取消尚未完成的资源写入。');
        const bytes = new Uint8Array(await item.file.slice(start, Math.min(item.size, start + 64 * 1024)).arrayBuffer());
        await invoke('append_asset_chunk', { id, chunk: Array.from(bytes) }); progress(start + bytes.byteLength);
      }
    }
    return preparedResourceSchema.parse(await invoke('finalize_document_resource', { id, name: item.name }));
  },
  verify: (noteId, id) => invoke('verify_document_resource', { noteId, id }),
  inspect: async (id, name) => { const value = await invoke('inspect_prepared_resource', { id, name }); return value ? preparedResourceSchema.parse(value) : null; },
  discard: id => invoke('discard_document_resource', { id }),
  release: (ids, tokens) => invoke('release_document_resources', { ids, tokens }),
};
export interface ResourceTarget { noteId: string; projectId: string | null; title: string; sessionId: string }
export interface ResourceEditor { noteId: string; sessionId: string; insert(resources: ResourceReceipt[]): boolean }
export type ResourceStatus = '待确认' | '准备中' | '关联中' | '核实中' | '就绪' | '已插入草稿' | '失败' | '未确认' | '已取消';
export interface ResourceItem extends SelectedResource {
  id: string; status: ResourceStatus; bytes: number; request?: ResourceRequest | undefined; receipt?: ResourceReceipt;
  stage?: string | undefined; problem?: string | undefined;
}
export interface ResourceTaskState {
  phase: 'idle' | 'selecting' | 'ready' | 'running' | 'results'; visible: boolean;
  target: ResourceTarget | null; items: ResourceItem[]; cancelRequested: boolean; error: string | null;
  editor: ResourceEditor | null;
  setEditor(editor: ResourceEditor | null): void;
  choose(): Promise<void>;
  receive(items: SelectedResource[]): void;
  show(): void; hide(): void; cancel(): void;
  run(): Promise<void>; insert(): void; dismiss(): Promise<void>; flush(): Promise<boolean>;
}
const reason = (error: unknown) => typeof error === 'string' ? error : error instanceof Error ? error.message : '资源操作失败，请重试。';

export function createResourceTasks(backend: ResourceBackend | undefined, current: () => ResourceTarget | null, blocked: () => boolean, files: ResourceFiles = nativeResourceFiles) {
  let pending: Promise<void> = Promise.resolve();
  const releaseUnused = (items: SelectedResource[]) => {
    for (let offset=0;offset<items.length;offset+=16) void files.release?.([],items.slice(offset,offset+16).filter(item=>!item.file).map(item=>item.token)).catch(()=>undefined);
  };
  const store = createStore<ResourceTaskState>((set, get) => {
    const update = (id: string, patch: Partial<ResourceItem>) => set({ items: get().items.map(item => item.id === id ? { ...item, ...patch } : item) });
    const load = (items: SelectedResource[], target: ResourceTarget) => {
      const unique = [...new Map(items.map(item => [item.token, item])).values()];
      if (unique.length > RESOURCE_LIMITS.files || unique.reduce((sum, item) => sum + item.size, 0) > RESOURCE_LIMITS.batchBytes) {
        releaseUnused(unique);
        set({ phase: 'results', error: '策略拒绝：每批最多 16 项 / 32 MiB，请重新选择。' }); return;
      }
      set({ phase: unique.length ? 'ready' : 'idle', target, items: unique.map(item => ({ ...item, id: crypto.randomUUID(), bytes: 0,
        status: '待确认', ...(item.error || item.size <= 0 || item.size > RESOURCE_LIMITS.fileBytes ? { status: '失败' as const, stage: '策略/授权', problem: item.error ?? '策略拒绝：空文件或单文件超过 8 MiB。' } : {}) })) });
    };
    const verify = async (item: ResourceItem, receipt: ResourceReceipt) => {
      const request = item.request ?? get().items.find(candidate => candidate.id === item.id)?.request;
      if (!request || receipt.id !== request.id || receipt.noteId !== request.noteId ||
        receipt.name !== request.file.name || receipt.image !== (request.file.kind === 'image') ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(receipt.assetId)) {
        update(item.id, { status: '未确认', stage: '数据库', problem: '资源回执与原固定请求不匹配；保留原任务，请核实重试。' });
        return;
      }
      update(item.id, { status: '核实中', receipt });
      try { await files.verify(receipt.noteId, receipt.id); update(item.id, { status: '就绪', receipt, problem: undefined }); }
      catch (error) { update(item.id, { status: '失败', stage: '资源核实', receipt, problem: reason(error) }); }
    };
    const requestFor = (item: ResourceItem, file: PreparedResource): ResourceRequest => {
      if (file.storageId !== item.id || file.source !== `mosaicmind-asset://${item.id}`) throw new Error('资源存储身份不符。');
      const target = get().target!;
      if (file.dimensions) Object.freeze(file.dimensions);
      return Object.freeze({ id: item.id, noteId: target.noteId, projectId: target.projectId, file: Object.freeze({ ...file }) });
    };
    const reconcileStorage = async (item: ResourceItem): Promise<boolean> => {
      try {
        const file = await files.inspect(item.id, item.name);
        update(item.id, { status: '失败', stage: '存储', request: file ? requestFor(item, file) : undefined, problem: file ? '已核实受管副本完成，尚未关联；重试继续使用该副本。' : '已核实尚未完成存储，可重试本项。' }); return false;
      } catch { update(item.id, { status: '未确认', stage: '存储', problem: '文件写入结果未确认，请重试核实。核实前不能关闭窗口或清理。' }); return true; }
    };
    const reconcile = async (item: ResourceItem): Promise<boolean> => {
      if (!item.request || !backend) return false;
      try {
        const receipt = await backend.inspectResource(item.request);
        if (receipt) { await verify(item, receipt); return true; }
        update(item.id, { status: '失败', stage: '数据库', problem: '已核实未提交，保留固定请求可重试。' }); return false;
      } catch { update(item.id, { status: '未确认', stage: '数据库', problem: '结果未确认；保留固定请求，请核实重试。核实前不能关闭窗口或清理文件。' }); return true; }
    };
    return {
      phase: 'idle', visible: false, target: null, items: [], cancelRequested: false, error: null, editor: null,
      setEditor: editor => set({ editor }), show: () => set({ visible: true }), hide: () => set({ visible: false }), cancel: () => set({ cancelRequested: true }),
      choose: async () => {
        if (get().phase !== 'idle' || blocked()) return;
        const target = current(); if (!target) { set({ visible: true, error: '请选择可编辑的 Markdown 文档。' }); return; }
        set({ phase: 'selecting', target: Object.freeze({ ...target }), visible: true, error: null, cancelRequested: false });
        pending = (async () => {
          try { const selected = await files.select(); if (get().cancelRequested || blocked()) { await files.release?.([], selected.map(item => item.token)); set({ phase: 'idle' }); return; } load(selected, target); }
          catch (error) { set({ phase: 'results', error: `选择/授权失败：${reason(error)}` }); }
        })(); await pending;
      },
      receive: items => {
        if (get().phase !== 'idle' || blocked()) { releaseUnused(items); set({ visible: true, error: '已有资源批次，请先处理或关闭结果，再粘贴/拖入。' }); return; }
        const target = current(); if (!target) { releaseUnused(items); return; }
        set({ target: Object.freeze({ ...target }), visible: true, error: null, cancelRequested: false }); load(items, target);
      },
      run: async () => {
        if (!['ready', 'results'].includes(get().phase) || blocked()) return;
        if (!backend) { set({ error: '资源数据库尚未连接，未写入。' }); return; }
        set({ phase: 'running', cancelRequested: false, error: null });
        pending = (async () => {
          try {
            for (let item of get().items) {
              if (['就绪', '已插入草稿'].includes(item.status)) continue;
              if (item.status === '未确认') { if (await (item.request ? reconcile(item) : reconcileStorage(item))) continue; item = get().items.find(next => next.id === item.id)!; }
              if (get().cancelRequested || blocked()) { update(item.id, { status: '已取消' }); continue; }
              if (item.receipt) { await verify(item, item.receipt); continue; }
              if (item.error || item.size <= 0 || item.size > RESOURCE_LIMITS.fileBytes) { update(item.id, { status: '失败', problem: item.error ?? '策略拒绝：空文件或单文件超过 8 MiB。' }); continue; }
              let request = item.request;
              if (!request) {
                update(item.id, { status: '准备中', problem: undefined, stage: '读取/存储/类型', bytes: 0 });
                try {
                  const file = await files.prepare(item, item.id, bytes => update(item.id, { bytes }), () => get().cancelRequested || blocked());
                  request = requestFor(item, file);
                  update(item.id, { request, bytes: file.size });
                } catch (error) {
                  if (!(await reconcileStorage(item))) update(item.id, { status: get().cancelRequested ? '已取消' : '失败', problem: reason(error) }); continue;
                }
              }
              if (get().cancelRequested || blocked()) {
                try { await files.discard(item.id); update(item.id, { status: '已取消', request: undefined }); }
                catch (error) { update(item.id, { status: '失败', stage: '清理', problem: reason(error) }); } continue;
              }
              update(item.id, { status: '关联中', stage: '数据库', request, problem: undefined });
              try { const receipt = await backend.commitResource(request); await verify({ ...item, request }, receipt); }
              catch (error) {
                if (!(await reconcile({ ...item, request }))) update(item.id, { status: '失败', stage: '数据库', problem: `关联未提交：${reason(error)}` });
              }
            }
          } finally { set({ phase: 'results' }); }
        })(); await pending;
      },
      insert: () => {
        const target = get().target, editor = get().editor, now = current();
        if (blocked() || !target || !editor || now?.noteId !== target.noteId || now.projectId !== target.projectId ||
          editor.noteId !== target.noteId || editor.sessionId !== now.sessionId) { set({ error: '目标文档或编辑会话已切换或不可编辑。资源保留在原文档；请打开目标文档后，在当前光标处明确插入。' }); return; }
        const ready = get().items.filter(item => item.status === '就绪' && item.receipt);
        if (!ready.length) return;
        if (!editor.insert(ready.map(item => item.receipt!))) { set({ error: '当前编辑器只读、处于预览或组合输入期间。请返回源码并结束输入，再确认插入。' }); return; }
        for (const item of ready) update(item.id, { status: '已插入草稿' });
        set({ error: null, visible: false });
      },
      dismiss: async () => {
        if (['running', 'selecting'].includes(get().phase)) return;
        if (get().items.some(item => item.status === '未确认')) { set({ error: '存在未确认关联，请先核实重试。' }); return; }
        for (const item of get().items) {
          if (item.receipt || item.error || item.bytes === 0 && !item.request && item.status === '待确认') continue;
          try { await files.discard(item.id); update(item.id, {status:'已取消',request:undefined,bytes:0,problem:'未提交资源已清理；如需继续，请明确重试本项。'}); }
          catch (error) { update(item.id, { status: '失败', stage: '清理', problem: reason(error) }); set({ error: '本批暂存清理未完成，请重试关闭结果。' }); return; }
        }
        try { await files.release?.(get().items.map(item => item.id), get().items.map(item => item.token)); }
        catch { set({ error: '资源授权释放失败，请重试关闭结果。' }); return; }
        set({ phase: 'idle', visible: false, items: [], target: null, error: null });
      },
      flush: async () => {
        get().cancel(); await pending;
        for (const item of get().items) if (item.status === '未确认') await (item.request ? reconcile(item) : reconcileStorage(item));
        return !get().items.some(item => ['未确认', '准备中', '关联中', '核实中'].includes(item.status));
      },
    };
  }); return store;
}
export type ResourceTaskStore = ReturnType<typeof createResourceTasks>;
