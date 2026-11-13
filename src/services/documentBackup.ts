import { createStore } from 'zustand/vanilla';
import { decodeNoteContent } from '../domain/noteContent';
import type { BackupSummary, DocumentBackupPort, RestoreResult } from '../domain/documentBackup';
import { createMarkdownAnalyzer } from './markdownPreviewClient';
import type { ExportTarget } from './markdownExportSource';

type Analyze = (raw: string, noteId: string, index: number) => Promise<readonly ExportTarget[]>;
const analyzeRecord: Analyze = async (raw, noteId, index) => {
  const content = decodeNoteContent(raw);
  if (content.format !== 'markdown') return [];
  const analyzer = createMarkdownAnalyzer();
  try {
    const result = await analyzer.analyze({ noteId, localVersion: index, source: content.source, purpose: 'references' });
    const targets = result.analysis.exportTargets;
    if (result.noteId !== noteId || result.localVersion !== index || !targets || targets.rejected) throw new Error('正文引用无法精确定位，完整备份/恢复已停止。');
    return targets.targets.sort((a, b) => a.start - b.start);
  } finally { analyzer.dispose(); }
};
const message = (error: unknown) => typeof error === 'string' ? error : error instanceof Error ? error.message : '备份任务失败，请核对原任务后重试。';
interface BackupState {
  formatVersion: number;
  busy: boolean; id: string | null; mode: 'create' | 'restore' | null; phase: string;
  summary: BackupSummary | null; completed: number; error: string | null; cancelled: boolean;
  restores: RestoreResult[]; pendingConfirmation: boolean; confirmed: boolean;
  start(mode: 'create' | 'restore'): Promise<void>; retry(): Promise<void>; confirm(): Promise<void>;
  inspect(): Promise<void>; cancel(): Promise<void>; dismiss(): Promise<void>; flush(): Promise<boolean>;
  resume(id: string): Promise<void>;
  progress(id: string, phase: string): void;
}
export function createDocumentBackup(port: DocumentBackupPort, analyze: Analyze = analyzeRecord) {
  let pending: Promise<void> = Promise.resolve();
  let checked = 0;
  const store = createStore<BackupState>((set, get) => {
    const inspect = async () => {
      try {
        const restores = await port.inspect(); set({ restores });
        if (!get().id) set({ phase: restores.some(r => r.phase === 'unknown') ? 'unknown' : 'idle' });
        const own = restores.find(r => r.id === get().id);
        if (own?.phase === 'restored') set({ phase: 'restored', error: null });
        else if (get().confirmed) set({ phase: own?.phase === 'unknown' ? 'unknown' : 'uncommitted' });
      } catch (error) { set({ error: message(error), phase: 'unknown' }); }
    };
    const work = (task: () => Promise<void>) => {
      if (get().busy) return pending;
      set({ busy: true, error: null });
      pending = (async () => { try { await task(); } catch (error) { set({ error: message(error) }); if (get().confirmed) await inspect(); else set({ phase: get().cancelled ? 'cancelled' : 'failed' }); } finally { set({ busy: false }); } })();
      return pending;
    };
    const run = async () => {
      const { id, mode } = get(); if (!id || !mode) return;
      let summary = get().summary;
      if (!summary) { summary = await port.begin(id, mode); if (!summary) { set({ phase: 'cancelled' }); return; } set({ summary }); }
      for (; checked < summary.records; checked++) {
        if (get().cancelled) { set({ phase: 'cancelled' }); return; }
        set({ phase: 'checking' });
        const record = await port.record(id, checked), targets = await analyze(record.raw, record.noteId, checked);
        await port.check(id, checked, targets); set({ completed: checked + 1 });
      }
      if (get().cancelled) { set({ phase: 'cancelled' }); return; }
      if (mode === 'restore') { set({ phase: 'ready', pendingConfirmation: true }); return; }
      set({ phase: 'writing' }); summary = await port.finish(id); set({ summary, phase: 'complete' });
    };
    const confirm = async (id: string) => {
      const result = await port.confirm(id);
      if (result.id !== id || result.phase !== 'restored' || result.result?.committed !== true) throw new Error('恢复回执与固定操作不匹配；保持未知并核对。');
      set({ phase: 'restored', restores: [...get().restores.filter(r => r.id !== id), result], pendingConfirmation: false });
    };
    return {
      formatVersion: port.formatVersion ?? 3,
      busy: false, id: null, mode: null, phase: 'idle', summary: null, completed: 0, error: null, cancelled: false,
      restores: [], pendingConfirmation: false, confirmed: false,
      progress: (id, phase) => { if (id === get().id && get().busy) set({ phase }); },
      start: mode => {
        if (get().id || get().busy || get().phase === 'unknown' || get().restores.some(r => r.phase !== 'restored')) return Promise.resolve(); checked = 0;
        set({ id: crypto.randomUUID(), mode, phase: 'snapshot', cancelled: false, confirmed: false }); return work(run);
      },
      confirm: () => {
        const { id, pendingConfirmation, busy } = get(); if (!id || !pendingConfirmation || busy) return Promise.resolve();
        set({ confirmed: true, pendingConfirmation: false, phase: 'preparing' }); return work(() => confirm(id));
      },
      retry: () => {
        const { id, confirmed, cancelled } = get(); if (!id || (cancelled && !confirmed)) return Promise.resolve();
        set({ cancelled: false });
        return work(async () => { if (confirmed) { await inspect(); if (get().phase === 'unknown') throw new Error('原恢复结果不可读；请核对，不能生成新请求。'); if (get().phase !== 'restored') await confirm(id); } else await run(); });
      },
      inspect: () => work(inspect),
      resume: id => {
        if (get().id || get().busy) return Promise.resolve();
        set({ id, mode: 'restore', confirmed: true, cancelled: false, phase: 'unknown' });
        return work(async () => { await inspect(); if (get().phase === 'uncommitted') await confirm(id); });
      },
      cancel: async () => {
        const { id, phase } = get(); if (!id || phase === 'committing' || phase === 'restored') return;
        set({ cancelled: true }); await port.cancel(id); await pending;
        if (get().confirmed) {
          await inspect();
          if (['restored', 'unknown'].includes(get().phase)) return;
        }
        set({ phase: 'cancelled', pendingConfirmation: false });
      },
      dismiss: async () => {
        if (get().busy || get().phase === 'unknown') return;
        if (get().id) await port.release(get().id!);
        checked = 0; set({ id: null, summary: null, mode: null, phase: 'idle', error: null, completed: 0, cancelled: false, confirmed: false, pendingConfirmation: false });
      },
      flush: async () => {
        if (get().busy && get().phase !== 'committing') await get().cancel(); else await pending;
        if (get().confirmed && get().phase !== 'restored') await inspect();
        return get().phase !== 'unknown' && !get().restores.some(r => r.phase === 'unknown');
      },
    };
  });
  return store;
}
export type DocumentBackupStore = ReturnType<typeof createDocumentBackup>;
