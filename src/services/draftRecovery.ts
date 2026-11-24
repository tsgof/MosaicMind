import { invoke } from '@tauri-apps/api/core';
import { createStore } from 'zustand/vanilla';
import { draftRecordSchema, type DraftPort, type DraftRecord, type SaveIntent } from '../domain/draftRecovery';
import { RepositoryError, type Note } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import type { DocumentSession } from '../editor/documentSession';
import { prepareNote } from './prepareNote';
import { createMarkdownAnalyzer } from './markdownPreviewClient';
import { assertSaveReceipt, fixedSaveIntent, sameDocumentBody } from '../domain/documentSnapshot';
import { resourceId } from '../domain/resourceReferences';

export const nativeDraftPort: DraftPort = {
  list: () => invoke('list_draft_checkpoints'),
  write: record => invoke('write_draft_checkpoint', { record }),
  discard: (sessionId, generation) => invoke('discard_draft_checkpoint', { sessionId, generation }),
  afterBodyWrite: () => invoke('acknowledge_draft_commit'),
  acknowledge: (record, intent) => invoke('acknowledge_history_operation', { record, intent }),
};
export type RecoveryState = 'ready' | 'retry' | 'committed' | 'conflict' | 'missing' | 'unknown';
export interface RecoveryEntry { record: DraftRecord; state: RecoveryState; message: string; current: Note | null }
interface RecoveryStateStore {
  entries: RecoveryEntry[]; diagnostics: string[]; error: string | null; busy: boolean;
  checkpoint: 'idle' | 'pending' | 'writing' | 'durable' | 'error'; checkpointVersion: number | null; pendingIntent: boolean;
  scan(): Promise<void>;
  retry(sessionId: string, canSubmit?: () => boolean): Promise<void>;
  ignore(sessionId: string): Promise<void>;
  clear(sessionId: string): Promise<void>;
}
const sameDraft = (record: DraftRecord, note: Note) => sameDocumentBody(record.draft, note);
const identity = (record: DraftRecord, note: Note) => record.noteId === note.id && record.createdAt === note.createdAt && record.projectId === (note.projectId ?? null);
const failure = '草稿检查点尚未落盘。最近输入可能只能保留在窗口中；请重试检查点。';

// One serial queue owns both checkpoints and intent transitions. Latest visible content and the
// immutable request are independent fields; a receipt never substitutes its body for the draft.
export function createDraftRecovery(repository: NoteRepository, port: DraftPort) {
  let attached: { session: DocumentSession; record: DraftRecord } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const trackedRecords = new WeakMap<DocumentSession, DraftRecord>();
  let disposed = false;
  let periodic: Promise<void> | null = null;
  let periodicRequested = false;
  const enqueue = <T,>(action: () => Promise<T>): Promise<T> => {
    const work = queue.catch(() => undefined).then(action); queue = work; return work;
  };
  const store = createStore<RecoveryStateStore>((set, get) => ({
    entries: [], diagnostics: [], error: null, busy: false, checkpoint: 'idle', checkpointVersion: null, pendingIntent: false,
    scan: async () => {
      if (get().busy) return;
      set({ busy: true, error: null });
      try {
        await queue.catch(() => undefined);
        const result = await port.list();
        const diagnostics = [...result.diagnostics];
        const entries: RecoveryEntry[] = [];
        for (const raw of result.records) {
          const parsed = draftRecordSchema.safeParse(raw);
          if (!parsed.success) { diagnostics.push('无法识别的草稿载荷已保留，未尝试恢复或提交。'); continue; }
          let record = parsed.data;
          if (record.sessionId === attached?.session.sessionId) continue;
          try {
            // Query the original operation first. A current revision alone cannot identify its result.
            const receipt = record.pending ? await repository.inspectSave(record.pending) : null;
            const current = await repository.find(record.noteId);
            if (receipt) {
              assertSaveReceipt(record.pending!, receipt, { noteId: record.noteId, createdAt: record.createdAt, projectId: record.projectId });
              record = { ...record, generation: record.generation + 1, pending: null, baseRevision: receipt.revision, committedVersion: record.pending!.version };
              await port.write(record);
            }
            const state: RecoveryState = !current || current.deletedAt || !identity(record, current) ? 'missing'
              : sameDraft(record, current) && !record.pending ? 'committed'
              : current.revision !== record.baseRevision ? 'conflict'
              : record.pending ? 'retry' : 'ready';
            // Older builds created a first checkpoint on closing an untouched tab.
            // Reclaim only a redundant baseline, never an edit, intent, or handoff.
            if (state === 'committed' && record.generation === 1 && record.localVersion === 0 &&
              !record.ignored && !record.supersedes && record.sessionId !== attached?.session.sessionId) {
              try { await port.discard(record.sessionId, record.generation); continue; }
              catch { diagnostics.push('未能清理已核实的空闲检查点；原记录已保留。'); }
            }
            const message = state === 'missing' ? '原文档已删除、不可用或身份变化；只能恢复安全副本。'
              : state === 'conflict' ? `数据库已为 r${current!.revision}，草稿基于 r${record.baseRevision}；保留原文档，只能恢复安全副本。`
              : state === 'retry' ? `原操作无回执，数据库仍为 r${record.baseRevision}；可以核实并重试原固定请求。`
              : state === 'committed' ? '数据库已包含此内容；无需再次提交，可以清理这份检查点。'
              : `草稿基于 r${record.baseRevision}，数据库修订一致；恢复后需明确保存。`;
            entries.push({ record, state, message, current });
          } catch {
            entries.push({ record, state: 'unknown', message: '回执、数据库或检查点确认暂不可用；提交结果待确认，保留原记录，请重新核对。', current: null });
          }
        }
        // A durable child checkpoint is the handoff receipt. Uncertain parents remain visible.
        const superseded = new Set(entries.filter(e => !e.record.pending).map(e => e.record.supersedes).filter(Boolean));
        set({ entries: entries.filter(e => e.record.pending || !superseded.has(e.record.sessionId)), diagnostics });
      } catch { set({ error: '无法读取私有草稿日志。现有正文可继续使用；恢复记录未清理，请重试核对。' }); }
      finally { set({ busy: false }); }
    },
    retry: async (sessionId, canSubmit = () => true) => {
      await get().scan();
      const entry = get().entries.find(e => e.record.sessionId === sessionId);
      if (!entry || entry.state !== 'retry' || !entry.record.pending) return;
      set({ busy: true, error: null });
      try {
        const p = fixedSaveIntent(entry.record.pending);
        await port.write({ ...entry.record, pending: p }); // Re-establish the exact durable intent before any write.
        if (!canSubmit()) return;
        if (p.historyRestore) await repository.save(p.id, p.draft, p.revision, p.operationId, p.historyRestore);
        else await repository.save(p.id, p.draft, p.revision, p.operationId);
      } catch { set({ error: '原固定请求仍未确认；请重新核对，草稿和操作 ID 已保留。' }); }
      finally { set({ busy: false }); await get().scan(); }
    },
    ignore: async sessionId => {
      const entry = get().entries.find(e => e.record.sessionId === sessionId);
      if (!entry || get().busy) return;
      set({ busy: true });
      let error: string | null = null;
      try { await port.write({ ...entry.record, generation: entry.record.generation + 1, ignored: !entry.record.ignored }); }
      catch { error = '忽略标记未落盘；原记录已保留。'; }
      finally { set({ busy: false }); await get().scan(); if (error) set({ error }); }
    },
    clear: async sessionId => {
      await get().scan();
      const entry = get().entries.find(e => e.record.sessionId === sessionId);
      if (!entry || entry.record.pending || entry.state === 'unknown' || get().busy) return;
      set({ busy: true });
      let error: string | null = null;
      try { await port.discard(sessionId, entry.record.generation); }
      catch { error = '清理未确认；原检查点已保留，请重新核对。'; }
      finally { set({ busy: false }); await get().scan(); if (error) set({ error }); }
    },
  }));
  const snapshot = (session: DocumentSession, validate = true) => {
    if (!attached || attached.session !== session || session.composing) return;
    const draft = validate ? prepareNote(session.draft).draft : {
      ...session.draft, content: session.draft.content.format === 'markdown'
        ? { ...session.draft.content, textFormat: { ...session.draft.content.textFormat } } : structuredClone(session.draft.content),
    };
    attached.record = { ...attached.record, draft, localVersion: session.localVersion,
      committedVersion: Math.max(attached.record.committedVersion, session.committedVersion), baseRevision: Math.max(attached.record.baseRevision, session.baseRevision), updatedAt: Date.now() };
  };
  const persist = (): Promise<void> => {
    clearTimeout(timer); timer = undefined;
    if (!attached) return Promise.resolve();
    const owner = attached;
    const record = draftRecordSchema.parse({ ...owner.record, draft: prepareNote(owner.record.draft).draft, generation: owner.record.generation + 1 });
    owner.record = record;
    store.setState({ checkpoint: 'writing' });
    return enqueue(async () => {
      try {
        await port.write(record);
        if (attached === owner && owner.record.generation === record.generation && owner.record.localVersion === record.localVersion) store.setState({ checkpoint: 'durable', checkpointVersion: record.localVersion, pendingIntent: !!record.pending, error: null });
      } catch (e) {
        if (attached === owner) store.setState({ checkpoint: 'error', error: failure });
        throw e;
      }
    });
  };
  const publishPeriodic = () => {
    timer = undefined;
    if (!attached || disposed || attached.session.composing) return;
    if (periodic) { periodicRequested = true; return; }
    const owner = attached;
    try {
      periodic = persist().catch(() => undefined).finally(() => {
        periodic = null;
        const again = periodicRequested && attached === owner;
        periodicRequested = false;
        if (again) publishPeriodic();
      });
    } catch { store.setState({ checkpoint: 'error', error: failure }); }
  };
  return {
    store,
    /** Resume a fixed external save through the existing private journal/retry state machine.
     * A later checkpoint is retained verbatim; it is never replaced by the older request. */
    async retryExternal(intent: SaveIntent, sessionId: string, createdAt: string, canSubmit: () => boolean) {
      const receipt = await repository.inspectSave(intent);
      if (receipt) { assertSaveReceipt(intent, receipt, { noteId: intent.id, createdAt, projectId: intent.draft.projectId ?? null }); return; }
      const current = await repository.find(intent.id);
      if (!current || current.deletedAt || current.createdAt !== createdAt || current.revision !== intent.revision ||
        (current.projectId ?? null) !== (intent.draft.projectId ?? null) || attached?.session.sessionId === sessionId || !canSubmit()) return;
      const listed = await port.list(), parsed = listed.records.map(r => draftRecordSchema.safeParse(r));
      if (listed.diagnostics.length || parsed.some(r => !r.success)) return;
      const found = parsed.find(r => r.success && r.data.sessionId === sessionId);
      if (found?.success) {
        if (JSON.stringify(found.data.pending) !== JSON.stringify(intent)) return;
      } else {
        const record = draftRecordSchema.parse({ schemaVersion: 1, sessionId, noteId: intent.id, generation: 1, createdAt,
          projectId: current.projectId ?? null, baseRevision: intent.revision, localVersion: intent.version, committedVersion: 0,
          draft: intent.draft, pending: intent, updatedAt: Date.now(), ignored: false, supersedes: null });
        await enqueue(() => port.write(record));
      }
      if (canSubmit()) await store.getState().retry(sessionId, canSubmit);
    },
    track(session: DocumentSession | null, note: Note | null, restored?: DraftRecord) {
      clearTimeout(timer); timer = undefined;
      periodicRequested = false;
      attached = session && note && session.draft.content.format === 'markdown' ? { session, record: restored ?? trackedRecords.get(session) ?? {
        schemaVersion: 1, sessionId: session.sessionId, noteId: note.id, createdAt: note.createdAt, projectId: note.projectId ?? null,
        generation: 0, baseRevision: note.revision, localVersion: 0, committedVersion: 0, draft: prepareNote(session.draft).draft,
        pending: null, updatedAt: Date.now(), ignored: false, supersedes: null,
      } } : null;
      store.setState({ checkpoint: restored ? 'durable' : 'idle', checkpointVersion: restored?.localVersion ?? null, pendingIntent: !!restored?.pending });
    },
    changed(session: DocumentSession) {
      if (!attached || attached.session !== session || disposed || session.composing) return;
      // Strings are immutable. Copy the small envelope on each key; perform full
      // codec/size validation at the same 750ms publication boundary, before I/O.
      try { snapshot(session, false); }
      catch { store.setState({ checkpoint: 'error', error: failure }); return; }
      store.setState({ checkpoint: 'pending' });
      // Throttle from the first change: continuous input cannot postpone the checkpoint forever.
      timer ??= setTimeout(publishPeriodic, 750);
    },
    async beforeSubmit(session: DocumentSession, pending: SaveIntent) {
      if (!attached || attached.session !== session) return;
      snapshot(session);
      attached.record = { ...attached.record, pending: fixedSaveIntent(pending) };
      store.setState({ pendingIntent: true });
      // Repository must not be called until the fixed intent is durable.
      try { await persist(); }
      catch (error) {
        if (error instanceof RepositoryError) throw error;
        throw new RepositoryError('storage', '草稿检查点未确认，暂不能继续保存。当前编辑仍保留；可在「恢复草稿」中核对记录后重试。');
      }
    },
    async confirmed(session: DocumentSession, pending: SaveIntent, note: Note) {
      if (!attached || attached.session !== session) return;
      const owner = attached;
      assertSaveReceipt(pending, note, session.identity);
      await port.afterBodyWrite?.();
      if (attached !== owner) return;
      snapshot(session);
      attached.record = { ...attached.record, pending: null, baseRevision: note.revision, committedVersion: pending.version };
      store.setState({ pendingIntent: false });
      // The DB result is confirmed even if checkpoint acknowledgement fails. A remaining durable
      // intent will be reconciled by its original receipt on restart. Never repeat with a new ID.
      const published = await persist().then(() => true, () => false);
      if (published) await port.acknowledge?.(owner.record, pending).catch(() => {
        store.setState({ diagnostics: [...new Set([...store.getState().diagnostics, '历史收据确认未完成；原精确收据保守保留。'])] });
      });
      if (published && attached === owner && owner.record.localVersion === owner.record.committedVersion && session.localVersion === pending.version) {
        const generation = owner.record.generation;
        await enqueue(() => port.discard(owner.record.sessionId, generation)).catch(() => {
          store.setState({ diagnostics: [...new Set([...store.getState().diagnostics, '已确认检查点清理未完成，记录仍保留。'])] });
        });
      }
    },
    async flush() {
      if (!attached) return true;
      const { session, record } = attached;
      if (session.composing) return false;
      if (session.localVersion === session.committedVersion && !record.pending && !session.recoveryHold &&
        store.getState().checkpoint !== 'error') return true;
      snapshot(session);
      try { await persist(); return true; } catch { return false; }
    },
    async prepareRestore(record: DraftRecord) {
      const next = draftRecordSchema.parse({ ...record, generation: record.generation + 1 });
      await enqueue(() => port.write(next));
      return next;
    },
    dispose() { disposed = true; clearTimeout(timer); },
  };
}
export type DraftRecovery = ReturnType<typeof createDraftRecovery>;

export async function recoveryResources(record: Pick<DraftRecord, 'draft' | 'noteId' | 'localVersion'>): Promise<string[]> {
  if (record.draft.content.format !== 'markdown') return [];
  // Use the same AST semantics as preview/export, including the leading FEFF offset fix.
  const worker = createMarkdownAnalyzer();
  try {
    const result = await worker.analyze({ source: record.draft.content.source, noteId: record.noteId, localVersion: record.localVersion, purpose: 'references' });
    if (result.noteId !== record.noteId || result.localVersion !== record.localVersion || !result.analysis.exportTargets || result.analysis.exportTargets.rejected) throw new Error('无法完整核实草稿资源引用');
    return [...new Set(result.analysis.exportTargets.targets.map(t => resourceId(t.url)).filter((id): id is string => id !== null))].sort();
  } finally { worker.dispose(); }
}
