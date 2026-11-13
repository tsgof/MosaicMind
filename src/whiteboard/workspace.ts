import { createStore } from 'zustand/vanilla';
import { emptyWhiteboard, resourceIds, validateWhiteboard, type WhiteboardDocument } from './domain';
import type { PreparedResource } from '../domain/documentResources';
import { boardIntent, type BoardCheckpoint, type BoardIntent, type BoardReceipt, type BoardRecord, type BoardTask, type WhiteboardRepository } from './repository';
import type { BoardFileHandler } from './tool';

export type BoardPhase = 'saved' | 'dirty' | 'saving' | 'unknown' | 'conflict' | 'recoveryHold';
export interface BoardSession {
  document: WhiteboardDocument; baseline: WhiteboardDocument; revision: number; deletedAt: string | null;
  sessionId: string; localVersion: number; savedVersion: number; generation: number; phase: BoardPhase;
  pending: BoardIntent | null; history: WhiteboardDocument[]; future: WhiteboardDocument[];
  composing: boolean; readonly: boolean; error: string | null; group: string | null;
}
export interface BoardEditorPort { apply(document: WhiteboardDocument): void; busy(): boolean; }
export class WhiteboardWorkspace {
  readonly store = createStore<{ sessions: Record<string, BoardSession>; activeId: string | null; error: string | null; closing: boolean }>(() => ({ sessions: {}, activeId: null, error: null, closing: false }));
  private ports = new Map<string, BoardEditorPort>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private journalTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private journals = new Map<string, Promise<void>>();
  private saves = new Map<string, Promise<boolean>>();
  private resources = new Map<string, Set<string>>();
  private disposed = false;
  private sequence = 0;
  visible = true;
  revealList: (() => void) | undefined;
  fileAction: BoardFileHandler | undefined;
  cancelFile: ((operationId: string) => Promise<boolean>) | undefined;
  private blockers = new Set<() => boolean | Promise<boolean>>();
  blockClose(check: () => boolean | Promise<boolean>) { this.blockers.add(check); return () => { this.blockers.delete(check); }; }
  constructor(readonly repository: WhiteboardRepository) {}
  get(id = this.store.getState().activeId) { return id ? this.store.getState().sessions[id] : undefined; }
  update(id: string, patch: Partial<BoardSession>) { const s = this.get(id); if (s) this.store.setState(state => ({ sessions: { ...state.sessions, [id]: { ...s, ...patch } } })); }
  private install(record: BoardRecord, active: boolean, sessionId: string = crypto.randomUUID()) {
    const document = validateWhiteboard(record.document);
    const state = this.store.getState();
    if (Object.keys(state.sessions).length >= 64) throw Error('budget_exceeded: 请先关闭已保存白板');
    const s: BoardSession = { ...record, document, baseline: document, sessionId, localVersion: 0, savedVersion: 0, generation: 0,
      phase: 'saved', pending: null, history: [], future: [], composing: false, readonly: !!record.deletedAt, error: null, group: null };
    this.resources.set(sessionId, new Set(resourceIds(document)));
    this.store.setState({ sessions: { ...state.sessions, [document.id]: s }, ...(active ? { activeId: document.id } : {}) }); return s;
  }
  async initialize() {
    for (const c of await this.repository.checkpoints()) {
      validateWhiteboard(c.record.document); validateWhiteboard(c.baseline);
      if (!c.pending && c.localVersion === c.savedVersion && !c.recoveryHold) { await this.repository.clearCheckpoint(c.sessionId, c.generation); continue; }
      const id = c.record.document.id;
      if (this.get(id)) { this.store.setState({ error: '发现同一白板的多个恢复记录，均保留在本机；请导出恢复副本后处理。' }); continue; }
      this.install(c.record, false, c.sessionId);
      this.update(id, { baseline: c.baseline, localVersion: c.localVersion, savedVersion: c.savedVersion, generation: c.generation, pending: c.pending, phase: 'recoveryHold', error: '恢复草稿待确认；自动保存已暂停。' });
      if (c.pending) {
        try { const receipt = await this.repository.receipt(c.pending); if (receipt) this.accept(id, c.pending, receipt); }
        catch { this.update(id, { phase: 'recoveryHold', error: '原保存回执尚未核实；草稿与原请求保留。' }); }
      }
      const current = this.get(id)!;
      if (current.phase === 'saved') await this.repository.clearCheckpoint(c.sessionId, c.generation);
      else this.update(id, { phase: 'recoveryHold' });
    }
  }
  async create(projectId: string | null, title = '未命名白板', id: string = crypto.randomUUID(), active = true, guard?: () => boolean, publishIntent?: (intent: BoardIntent) => Promise<void>) {
    if (guard && !guard()) throw Error('permission_denied');
    if (active && !await this.protect()) throw Error('draft_protected');
    if (this.get(id) || await this.repository.load(id)) throw Error('operation_reused: 白板身份已存在，原草稿保留');
    if (guard && !guard()) throw Error('permission_denied');
    const s = this.install({ document: emptyWhiteboard(projectId, title, id), revision: 0, deletedAt: null }, active);
    const intent = await boardIntent({ operationId: id, documentId: id, sessionId: s.sessionId, localVersion: 1, expectedRevision: 0, kind: 'create', snapshot: s.document });
    this.update(id, { localVersion: 1, phase: 'dirty', pending: intent });
    // Tool identity and the exact native request are durable before the first write.
    await publishIntent?.(intent);
    if (!await this.save(id, 'save', guard)) throw Error(this.get(id)?.error ?? 'unknown'); return this.get(s.document.id)!;
  }
  async open(id: string) {
    const seq = ++this.sequence;
    if (!await this.protect()) return false;
    const record = this.get(id) ? null : await this.repository.load(id);
    if (seq !== this.sequence || this.disposed) return false;
    if (!this.get(id)) { if (!record) throw Error('not_found'); this.install(record, true); }
    else this.store.setState({ activeId: id });
    return true;
  }
  register(id: string, port: BoardEditorPort) { this.ports.set(id, port); return () => { if (this.ports.get(id) === port) this.ports.delete(id); }; }
  canEdit(id: string) { const s = this.get(id); return !!s && s.revision > 0 && !this.disposed && !this.store.getState().closing && !s.deletedAt && !s.readonly && s.phase !== 'recoveryHold'; }
  async attachPreparedResource(id: string, file: PreparedResource) {
    const sessionId = this.get(id)?.sessionId; if (!sessionId || file.kind !== 'image') throw Error('resource_denied');
    await this.repository.attach(id, file);
    if (this.get(id)?.sessionId !== sessionId) throw Error('stale_session');
    this.resources.get(sessionId)!.add(file.storageId);
  }
  change(id: string, next: WhiteboardDocument, group: string = crypto.randomUUID(), fromEditor = false) {
    const s = this.get(id); if (!s || !this.canEdit(id)) throw Error('read_only');
    if (!fromEditor && (s.composing || this.ports.get(id)?.busy())) throw Error('composition_active');
    const fixed = validateWhiteboard(next);
    if (fixed.id !== id || fixed.projectId !== s.document.projectId) throw Error('invalid_identity');
    if (resourceIds(fixed).some(resourceId => !this.resources.get(s.sessionId)?.has(resourceId))) throw Error('resource_denied: 图片尚未获得该白板的宿主授权');
    if (JSON.stringify(fixed) === JSON.stringify(s.document)) return false;
    const history = s.group === group ? s.history : [...s.history, s.document];
    let bytes = 0; const retained: WhiteboardDocument[] = [];
    for (const h of history.slice(-100).reverse()) { const size = JSON.stringify(h).length * 2; if (bytes + size > 32 * 1024 * 1024) break; bytes += size; retained.unshift(h); }
    // Prevalidated synchronous application: a rejected editor transaction never
    // installs a new host snapshot or creates a second undo entry.
    if (!fromEditor) this.ports.get(id)?.apply(fixed);
    this.update(id, { document: fixed, history: retained, future: [], group, localVersion: s.localVersion + 1,
      phase: ['conflict', 'unknown'].includes(s.phase) ? s.phase : 'dirty', error: s.phase === 'conflict' ? s.error : null });
    this.schedule(id); return true;
  }
  undo(id = this.store.getState().activeId, redo = false) {
    const s = this.get(id); if (!s || !id || !this.canEdit(id) || s.composing || this.ports.get(id)?.busy()) return false;
    const source = redo ? s.future : s.history, target = source.at(-1); if (!target) return false;
    this.ports.get(id)?.apply(target);
    this.update(id, { document: target, history: redo ? [...s.history, s.document] : source.slice(0, -1), future: redo ? source.slice(0, -1) : [...s.future, s.document], group: null, localVersion: s.localVersion + 1, phase: s.phase === 'conflict' ? s.phase : 'dirty' });
    this.schedule(id); return true;
  }
  private schedule(id: string) {
    clearTimeout(this.timers.get(id)); clearTimeout(this.journalTimers.get(id));
    this.journalTimers.set(id, setTimeout(() => { void this.checkpoint(id).catch(error => this.update(id, { error: String(error) })); }, 750));
    if (!['conflict', 'unknown', 'recoveryHold'].includes(this.get(id)!.phase)) this.timers.set(id, setTimeout(() => { void this.save(id); }, 600));
  }
  view(id: string, viewport: WhiteboardDocument['viewport']) {
    const s = this.get(id); if (!s || !this.canEdit(id) || JSON.stringify(viewport) === JSON.stringify(s.document.viewport)) return;
    const document = validateWhiteboard({ ...s.document, viewport });
    this.update(id, { document, localVersion: s.localVersion + 1, phase: ['conflict', 'unknown'].includes(s.phase) ? s.phase : 'dirty' }); this.schedule(id);
  }
  async checkpoint(id: string, effectTask?: BoardTask) {
    const s = this.get(id); if (!s) return;
    const generation = s.generation + 1; this.update(id, { generation });
    const record: BoardCheckpoint = structuredClone({ sessionId: s.sessionId, generation, record: { document: s.document, revision: s.revision, deletedAt: s.deletedAt }, baseline: s.baseline,
      localVersion: s.localVersion, savedVersion: s.savedVersion, pending: s.pending, recoveryHold: s.phase === 'recoveryHold' });
    const task = (this.journals.get(id) ?? Promise.resolve()).catch(() => undefined).then(() => this.repository.checkpoint(record, effectTask)); this.journals.set(id, task); await task;
  }
  private accept(id: string, intent: BoardIntent, receipt: BoardReceipt) {
    const s = this.get(id); if (!s || s.sessionId !== intent.value.sessionId) throw Error('stale_session');
    const r = intent.value;
    if (receipt.operationId !== r.operationId || receipt.requestHash !== intent.requestHash || receipt.documentId !== id || receipt.sessionId !== s.sessionId || receipt.localVersion !== r.localVersion || receipt.revision !== r.expectedRevision + 1) throw Error('invalid_receipt');
    this.update(id, { baseline: r.snapshot, revision: receipt.revision, savedVersion: r.localVersion, pending: null, deletedAt: receipt.deletedAt, readonly: !!receipt.deletedAt,
      phase: s.localVersion === r.localVersion ? 'saved' : 'dirty', error: null });
  }
  async saveFixed(intent: BoardIntent, guard: () => boolean) {
    const id = intent.value.documentId, s = this.get(id);
    if (!guard()) throw Error('permission_denied');
    if (!s || !this.visible || this.store.getState().activeId !== id || s.sessionId !== intent.value.sessionId || s.revision !== intent.value.expectedRevision) throw Error('stale_snapshot');
    if (s.pending && s.pending.request !== intent.request) throw Error('operation_in_progress');
    if (!s.pending && (s.localVersion !== intent.value.localVersion || JSON.stringify(s.document) !== JSON.stringify(intent.value.snapshot))) throw Error('stale_snapshot');
    if (s.phase === 'conflict' || s.phase === 'recoveryHold') throw Error('draft_protected');
    this.update(id, { pending: intent });
    await this.saveOnce(id, intent.value.kind === 'trash' ? 'trash' : intent.value.kind === 'restore' ? 'restore' : 'save', guard);
    return this.repository.receipt(intent);
  }
  async save(id = this.store.getState().activeId, kind: 'save' | 'trash' | 'restore' = 'save', guard?: () => boolean): Promise<boolean> {
    if (!id) return true;
    for (let n = 0; n < 16; n++) {
      if (guard && !guard()) return false;
      const ok = await this.saveOnce(id, kind, guard), s = this.get(id);
      if (!s) return ok;
      if (!ok && s.phase !== 'dirty') return false;
      if (kind === 'trash' && !s.deletedAt || kind === 'restore' && !!s.deletedAt || s.pending || s.localVersion !== s.savedVersion) continue;
      return ok;
    }
    return false;
  }
  private saveOnce(id: string, kind: 'save' | 'trash' | 'restore', guard?: () => boolean): Promise<boolean> {
    if (!id) return Promise.resolve(true);
    clearTimeout(this.timers.get(id)); if (this.saves.has(id)) return this.saves.get(id)!;
    const run = async () => {
      let s = this.get(id); if (!s) return true;
      if (s.composing || this.ports.get(id)?.busy() || s.phase === 'recoveryHold' || s.phase === 'conflict') return false;
      if (s.localVersion === s.savedVersion && !s.pending && kind === 'save') return true;
      if (s.deletedAt && kind !== 'restore') return kind === 'save';
      const sessionId = s.sessionId;
      try {
        const intent = s.pending ?? await boardIntent({ operationId: crypto.randomUUID(), documentId: id, sessionId, localVersion: s.localVersion, expectedRevision: s.revision, kind: s.revision === 0 ? 'create' : kind, snapshot: s.document });
        if (this.get(id)?.sessionId !== sessionId) return false;
        this.update(id, { pending: intent, phase: 'saving', error: null });
        await this.checkpoint(id);
        if (guard && !guard()) throw Error('permission_denied');
        // Resolve the exact old operation first, even when the previous IPC timed out.
        const receipt = await this.repository.receipt(intent) ?? await this.repository.commit(intent);
        this.accept(id, intent, receipt); await this.checkpoint(id);
        s = this.get(id)!;
        if (s.localVersion === s.savedVersion) await this.repository.clearCheckpoint(sessionId, s.generation);
        else this.schedule(id);
        return s.phase === 'saved';
      } catch (error) {
        if (this.get(id)?.sessionId !== sessionId) return false;
        const message = String(error); this.update(id, { phase: /conflict/.test(message) ? 'conflict' : 'unknown', error: message });
        try { await this.checkpoint(id); } catch { this.update(id, { error: `${message}；恢复检查点未能落盘，请保留窗口并重试。` }); }
        return false;
      }
    };
    const p = Promise.resolve().then(run).finally(() => this.saves.delete(id)); this.saves.set(id, p); return p;
  }
  async protect() { const id = this.store.getState().activeId; return !id || await this.save(id); }
  async close(id = this.store.getState().activeId) {
    if (!id || !await this.save(id)) return false;
    clearTimeout(this.timers.get(id)); clearTimeout(this.journalTimers.get(id)); await this.journals.get(id);
    const s = this.get(id)!; await this.repository.clearCheckpoint(s.sessionId, s.generation);
    this.resources.delete(s.sessionId);
    const sessions = { ...this.store.getState().sessions }; delete sessions[id]; this.store.setState({ sessions, ...(this.store.getState().activeId === id ? { activeId: null } : {}) }); return true;
  }
  async recover(id: string) {
    const s = this.get(id); if (!s || s.phase !== 'recoveryHold') return false;
    // An unchanged head permits the fixed request; a changed head always requires a copy.
    const head = await this.repository.load(id);
    if ((head?.revision ?? 0) !== s.revision || head?.deletedAt) { this.update(id, { error: '保存版本已变化，请创建恢复副本；不采纳其他写入者 revision。' }); return false; }
    this.update(id, { phase: 'dirty', error: null }); return this.save(id);
  }
  async recoveryCopy(id: string) {
    const source = this.get(id); if (!source || source.composing || this.ports.get(id)?.busy()) throw Error('composition_active');
    const copyId = crypto.randomUUID(), document = { ...source.document, id: copyId, title: source.document.title.slice(0, 190) + '（恢复副本）' };
    // Resource bindings are copied by the native explicit copy command before save.
    if (!this.get(copyId)) this.install({ document, revision: 0, deletedAt: null }, false);
    const copy = this.get(copyId)!;
    const pending = await boardIntent({ operationId: crypto.randomUUID(), documentId: copyId, sessionId: copy.sessionId, localVersion: 1, expectedRevision: 0, kind: 'copy', sourceDocumentId: id, snapshot: document });
    this.update(copyId, { localVersion: 1, phase: 'dirty', pending });
    if (!await this.save(copyId)) return false;
    if (this.get(id)?.localVersion === source.localVersion && this.get(id)?.sessionId === source.sessionId) {
      await this.repository.clearCheckpoint(source.sessionId, this.get(id)!.generation);
      const sessions = { ...this.store.getState().sessions }; delete sessions[id]; this.store.setState({ sessions });
      this.resources.delete(source.sessionId);
    }
    this.store.setState({ activeId: copyId }); return true;
  }
  async flush() {
    this.store.setState({ closing: true });
    try {
      const results = await Promise.allSettled(Object.keys(this.store.getState().sessions).map(async id => { const saved = await this.save(id); if (!saved) await this.checkpoint(id); return saved; }));
      const files = await Promise.allSettled([...this.blockers].map(check => check()));
      return [...results, ...files].every(r => r.status === 'fulfilled' && r.value);
    }
    finally { this.store.setState({ closing: false }); }
  }
  dispose() { this.disposed = true; ++this.sequence; this.timers.forEach(clearTimeout); this.journalTimers.forEach(clearTimeout); this.ports.clear(); this.resources.clear(); }
}
