import { createStore } from 'zustand/vanilla';
import { invoke } from '@tauri-apps/api/core';
import { createMarkdownAnalyzer } from './markdownPreviewClient';
import type { ExportTarget, ExportTargets } from './markdownExportSource';

export interface ExportSnapshot {
  id: string; noteId: string; projectId: string | null; version: number; revision: number;
  title: string; source: string; bom: boolean; eol: 'lf' | 'crlf'; status: string;
  mode: 'markdown' | 'bundle'; targets: readonly ExportTarget[]; rejected: number;
}
export interface ExportResult {
  state: 'authorized' | 'preparing' | 'ready' | 'failed' | 'publishing' | 'unknown' | 'published' | 'partial' | 'cancelled';
  name: string; location?: string; issues: { reference?: number; reason: string }[]; completed: number;
  files: { name: string; sha256: string; size: number }[];
}
export interface ExportFiles {
  analyze(snapshot: ExportSnapshot): Promise<ExportTargets>;
  select(request: ExportSnapshot): Promise<ExportResult | null>;
  prepare(id: string): Promise<ExportResult>;
  publish(id: string, allowPartial: boolean): Promise<ExportResult>;
  inspect(id: string): Promise<ExportResult | null>;
  cancel(id: string): Promise<void>;
  release(id: string): Promise<void>;
}
export const nativeExportFiles: ExportFiles = {
  async analyze(snapshot) {
    const worker = createMarkdownAnalyzer();
    try {
      const result = await worker.analyze({ noteId: snapshot.noteId, localVersion: snapshot.version, source: snapshot.source, purpose: 'references' });
      if (result.noteId !== snapshot.noteId || result.localVersion !== snapshot.version || !result.analysis.exportTargets) throw new Error('导出解析身份不匹配。');
      return result.analysis.exportTargets;
    } finally { worker.dispose(); }
  },
  select: request => invoke('select_document_export', { request }),
  prepare: id => invoke('prepare_document_export', { id }),
  publish: (id, allowPartial) => invoke('publish_document_export', { id, allowPartial }),
  inspect: id => invoke('inspect_document_export', { id }),
  cancel: id => invoke('cancel_document_export', { id }),
  release: id => invoke('release_document_export', { id }),
};
type Captured = Omit<ExportSnapshot, 'id' | 'mode' | 'targets' | 'rejected'>;
interface ExportState {
  visible: boolean; busy: boolean; phase: string; snapshot: ExportSnapshot | null; result: ExportResult | null;
  error: string | null; cancelRequested: boolean; completed: number; total: number;
  open(): void; hide(): void; start(mode: 'markdown' | 'bundle'): Promise<void>;
  retry(): Promise<void>; publish(partial: boolean): Promise<void>; cancel(): Promise<void>; dismiss(): Promise<void>; flush(): Promise<boolean>;
  setGuard(guard: (() => boolean) | null): void;
  progress(id: string, completed: number, total: number, phase: string): void;
}
const message = (error: unknown) => typeof error === 'string' ? error : error instanceof Error ? error.message : '导出操作失败，请核实后重试。';
export function createDocumentExport(capture: () => Captured | null, blocked: () => boolean, files: ExportFiles = nativeExportFiles) {
  let pending: Promise<void> = Promise.resolve(), guard: (() => boolean) | null = null;
  let authorized = false, parsed = false, publishIntent: boolean | null = null;
  const store = createStore<ExportState>((set, get) => {
    const reconcile = async () => {
      const s = get().snapshot; if (!s) return;
      try { const result = await files.inspect(s.id); authorized = !!result; set({ result, phase: result?.state ?? 'failed' }); }
      catch { set({ phase: 'unknown', error: '导出结果未确认；请保持窗口，核实原操作后重试。' }); }
    };
    const work = (task: () => Promise<void>) => {
      if (get().busy) return pending;
      set({ busy: true, error: null });
      pending = (async () => {
        try { await task(); }
        catch (error) { set({ error: message(error) }); await reconcile(); }
        finally { set({ busy: false }); }
      })(); return pending;
    };
    const cancel = async () => {
      const s = get().snapshot;
      if (s && authorized) { await files.cancel(s.id); const result = await files.inspect(s.id); set({ result, phase: result?.state ?? 'cancelled' }); }
      else set({ phase: 'cancelled' });
    };
    const prepare = async () => {
      let snapshot = get().snapshot; if (!snapshot) return;
      if (!parsed) {
        set({ phase: '解析固定草稿' });
        const analysis = snapshot.mode === 'bundle' ? await files.analyze(snapshot) : { targets: [], rejected: 0 };
        snapshot = Object.freeze({ ...snapshot, targets: Object.freeze(analysis.targets.sort((a, b) => a.start - b.start).map(t => Object.freeze({ ...t }))), rejected: analysis.rejected });
        set({ snapshot }); parsed = true;
      }
      if (get().cancelRequested) { await cancel(); return; }
      if (!authorized) {
        set({ phase: '原生选择目标' }); const result = await files.select(snapshot);
        if (!result) { set({ phase: 'cancelled' }); return; }
        authorized = true; set({ result });
      }
      if (get().cancelRequested) { await cancel(); return; }
      set({ phase: '读取 / 暂存 / 校验', completed: 0 }); const result = await files.prepare(snapshot.id);
      set({ result, phase: result.state, completed: result.completed });
      if (get().cancelRequested) await cancel();
    };
    return {
      visible: false, busy: false, phase: 'idle', snapshot: null, result: null, error: null, cancelRequested: false, completed: 0, total: 0,
      setGuard: value => { guard = value; },
      open: () => set({ visible: true }), hide: () => set({ visible: false }),
      progress: (id, completed, total, phase) => { if (get().snapshot?.id === id && get().busy) set({ completed, total, phase }); },
      start: mode => {
        if (get().busy || get().snapshot || blocked()) return Promise.resolve();
        if (guard && !guard()) { set({ error: '组合输入尚未结束或编辑器不可用，请确认输入后导出。' }); return Promise.resolve(); }
        const captured = capture(); if (!captured) { set({ error: '请选择有效 Markdown 文档。' }); return Promise.resolve(); }
        // Check UTF-8 size before Worker parsing or allocating encoded body buffers.
        let bytes = 0;
        for (const char of captured.source) {
          const point = char.codePointAt(0)!;
          bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
          if (bytes > 4_000_000) { set({ error: '导出正文最多 4 MB。' }); return Promise.resolve(); }
        }
        const snapshot = Object.freeze({ ...captured, id: crypto.randomUUID(), mode, targets: Object.freeze([]), rejected: 0 });
        authorized = false; parsed = false; publishIntent = null;
        set({ snapshot, result: null, error: null, cancelRequested: false });
        return work(prepare);
      },
      retry: () => work(async () => {
        await reconcile(); if (get().phase === 'unknown') return;
        if (get().result?.state === 'published' || get().result?.state === 'partial') return;
        if (publishIntent !== null && get().result?.state === 'ready') {
          const result = await files.publish(get().snapshot!.id, publishIntent); set({ result, phase: result.state });
        } else await prepare();
      }),
      publish: partial => {
        if (blocked() || get().phase !== 'ready') return Promise.resolve();
        if (get().result?.issues.length && !partial) { set({ error: '资源不完整，请明确确认部分导出。' }); return Promise.resolve(); }
        publishIntent = partial;
        return work(async () => {
          set({ phase: '发布 / 核实' }); const result = await files.publish(get().snapshot!.id, partial);
          set({ result, phase: result.state });
          if (get().cancelRequested) await cancel();
        });
      },
      cancel: async () => { set({ cancelRequested: true }); await pending; await work(cancel); },
      dismiss: async () => {
        set({ cancelRequested: true }); await pending;
        await work(async () => { await cancel(); if (get().snapshot && authorized) await files.release(get().snapshot!.id); authorized = false; parsed = false; set({ phase: 'idle', snapshot: null, result: null, visible: false, error: null, cancelRequested: false }); });
      },
      flush: async () => {
        set({ cancelRequested: true }); await pending;
        if (!get().snapshot) return true;
        await work(cancel);
        return !get().busy && !get().error && ['published', 'partial', 'cancelled'].includes(get().phase);
      },
    };
  }); return store;
}
export type DocumentExportStore = ReturnType<typeof createDocumentExport>;
