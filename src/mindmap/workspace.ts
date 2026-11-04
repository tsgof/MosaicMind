import { MindmapSearch } from './search';
import { MindmapVersionHistory } from './versionHistory';
import { endpointError } from './relationships';
import { styleResolver } from './styles';
import { createStore } from 'zustand/vanilla';
import {
  applyCommand,
  importDocument,
  newDocument,
  uid,
  validateDocument,
  type Command,
  type MindmapDocument,
  type Relationship,
} from './domain';
import {
  makeIntent,
  type Checkpoint,
  type Intent,
  type MindmapRepository,
  type Receipt,
  type ViewState,
} from './repository';
import { computeLayout, type LayoutTopic } from './layout';
import { structureMove } from './keyboard';

export type SavePhase = 'saved' | 'dirty' | 'saving' | 'unknown' | 'conflict' | 'error' | 'recoveryHold';
export interface EndpointEdit {
  relationId: string;
  end: 'sourceId' | 'targetId';
  candidateId: string;
  document: MindmapDocument;
  folds: Record<string, boolean>;
  sessionId: string;
}
export interface MindmapSession extends Checkpoint {
  endpointEdit: EndpointEdit | null;
  relationReveal: { id: string; token: string } | null;
  phase: SavePhase;
  error: string | null;
  composing: boolean;
  history: MindmapDocument[];
  future: MindmapDocument[];
  historyKey: string | null;
  historyTime: number;
  relationId: string | null;
  operationMode: boolean;
  navigationCollapsed: Record<string, boolean>;
}
interface State {
  sessions: Record<string, MindmapSession>;
  activeId: string | null;
  recovered: string[];
  error: string | null;
  listVersion: number;
  closing: boolean;
}
const emptyView = (): ViewState => ({
  viewport: { x: 300, y: 240, zoom: 1 },
  selection: [],
  outline: false,
  inspector: true,
});
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
export class MindmapWorkspace {
  readonly blockers = new Map<string, () => Promise<boolean>>();
  readonly measurements = new Map<string, LayoutTopic[]>();
  readonly store = createStore<State>(() => ({
    sessions: {},
    activeId: null,
    recovered: [],
    error: null,
    listVersion: 0,
    closing: false,
  }));
  readonly search = new MindmapSearch(this);
  readonly versions = new MindmapVersionHistory(this);
  private externalGuards = new Map<string, () => boolean>();
  private saves = new Map<string, Promise<boolean>>();
  private saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Immutable snapshot sizes only: never retain an extra serialized copy of history.
  private snapshotBytes = new WeakMap<MindmapDocument, number>();
  private historyBytes(history: MindmapDocument[]) {
    let bytes = 2 * (Math.max(1, history.length) + 1); // JSON array delimiters/commas, UTF-16 estimate as before.
    for (const document of history) {
      let size = this.snapshotBytes.get(document);
      if (size === undefined) {
        size = JSON.stringify(document).length * 2;
        this.snapshotBytes.set(document, size);
      }
      bytes += size;
    }
    return bytes;
  }
  private checkpointTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private journals = new Map<string, Promise<void>>();
  private viewTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private views = new Map<string, Promise<unknown>>();
  private disposed = false;
  private openSequence = 0;
  constructor(
    readonly repository: MindmapRepository,
    readonly sessionBudgetBytes = 256 * 1024 * 1024,
  ) {
    this.store.subscribe((state, previous) => {
      if (state.activeId !== previous.activeId)
        for (const s of Object.values(state.sessions)) {
          if (s.endpointEdit || s.relationReveal) this.put(s.document.id, { endpointEdit: null, relationReveal: null });
        }
    });
  }
  get(id = this.store.getState().activeId) {
    return id ? this.store.getState().sessions[id] : undefined;
  }
  private put(id: string, patch: Partial<MindmapSession>) {
    const state = this.store.getState(),
      s = state.sessions[id];
    if (s) this.store.setState({ sessions: { ...state.sessions, [id]: { ...s, ...patch } } });
  }
  private install(s: MindmapSession, active = true) {
    let state = this.store.getState();
    // Admission only: never discard an existing draft, receipt or undo stack to
    // make room. Existing sessions remain editable/retryable above this soft cap.
    if (active && !s.recoveryOf && !state.sessions[s.document.id] && this.retainedBytes(s) > this.sessionBudgetBytes)
      throw Error('导图会话总量达到内存预算；已保留现有草稿与撤销历史，请先保存并重启工作区。');
    if (!state.sessions[s.document.id] && Object.keys(state.sessions).length >= 64) {
      const clean = Object.values(state.sessions).find(
        (candidate) =>
          candidate.document.id !== state.activeId &&
          candidate.phase === 'saved' &&
          !candidate.edit &&
          !candidate.pending &&
          !candidate.history.length &&
          !candidate.future.length &&
          !this.saves.has(candidate.document.id) &&
          !candidate.recoveryOf,
      );
      if (!clean) throw Error('最多保留 64 个导图会话；请先处理未保存或恢复中的导图。');
      this.remove(clean.document.id);
      state = this.store.getState();
    }
    this.store.setState({
      sessions: { ...state.sessions, [s.document.id]: s },
      ...(active ? { activeId: s.document.id } : {}),
    });
  }
  retainedBytes(extra?: MindmapSession) {
    const documents = new Set<MindmapDocument>();
    let bytes = 0;
    for (const s of [...Object.values(this.store.getState().sessions), ...(extra ? [extra] : [])]) {
      for (const d of [
        s.document,
        s.baseline,
        ...s.history,
        ...s.future,
        ...(s.pending ? [s.pending.value.snapshot] : []),
      ])
        documents.add(d);
      bytes += (s.pending?.request.length ?? 0) * 2 + (s.edit?.text.length ?? 0) * 2 + 1024;
    }
    for (const d of documents) {
      const size = this.snapshotBytes.get(d) ?? JSON.stringify(d).length * 2;
      this.snapshotBytes.set(d, size);
      bytes += size;
    }
    return bytes;
  }
  private session(document: MindmapDocument, revision: number, deletedAt: string | null = null): MindmapSession {
    return {
      document,
      baseline: document,
      revision,
      deletedAt,
      sessionId: uid(),
      version: 0,
      savedVersion: revision ? 0 : -1,
      generation: 0,
      pending: null,
      edit: null,
      phase: revision ? 'saved' : 'dirty',
      error: null,
      composing: false,
      history: [],
      future: [],
      historyKey: null,
      historyTime: 0,
      view: emptyView(),
      relationId: null,
      endpointEdit: null,
      relationReveal: null,
      operationMode: false,
      navigationCollapsed: {},
      recoveryOf: null,
    };
  }
  async initialize() {
    const checkpoints = await this.repository.checkpoints();
    for (const c of checkpoints) {
      validateDocument(c.document);
      validateDocument(c.baseline);
      const s: MindmapSession = {
        ...this.session(c.document, c.revision, c.deletedAt),
        ...c,
        phase: 'recoveryHold',
        history: [],
        future: [],
        composing: false,
      };
      if (s.pending) {
        const original = JSON.parse(s.pending.request) as Intent['value'];
        if (
          canonical(original) !== canonical(s.pending.value) ||
          s.pending.value.mapId !== s.document.id ||
          s.pending.value.sessionId !== s.sessionId
        )
          throw Error('导图恢复意图身份损坏，检查点保留。');
        validateDocument(original.snapshot);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.pending.request));
        const requestHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
        if (requestHash !== s.pending.requestHash) throw Error('导图恢复意图哈希损坏，检查点保留。');
        s.pending = { ...s.pending, value: original };
        try {
          const r = await this.repository.receipt(s.pending);
          if (r) this.accept(s, s.pending, r);
        } catch (e) {
          s.error = message(e);
        }
      }
      if (s.version === s.savedVersion && !s.pending && !s.edit) {
        if (s.recoveryOf) {
          s.phase = 'saved';
          this.install(s, false);
          continue;
        }
        await this.repository.clearCheckpoint(s.sessionId, s.generation);
        continue;
      }
      s.phase = 'recoveryHold';
      this.install(s, false);
      this.store.setState((st) => ({ recovered: [...st.recovered, s.document.id] }));
    }
    for (const s of Object.values(this.store.getState().sessions))
      if (s.phase === 'saved' && s.recoveryOf) await this.finishRecoveryCopy(s.document.id);
  }
  async open(id: string) {
    const sequence = ++this.openSequence;
    try {
      if (this.get()?.composing) throw Error('请先完成当前候选输入。');
      if (this.get(id)) {
        this.store.setState({ activeId: id });
        await this.repository.view(id);
        this.store.setState((st) => ({ listVersion: st.listVersion + 1 }));
        return;
      }
      const record = await this.repository.load(id);
      if (sequence !== this.openSequence) return;
      if (!record) throw Error('导图不存在。');
      const view = await this.repository.view(id);
      if (sequence !== this.openSequence) return;
      const s = this.session(record.document, record.revision, record.deletedAt);
      if (view) s.view = view;
      this.install(s);
      this.store.setState({ error: null, listVersion: this.store.getState().listVersion + 1 });
    } catch (e) {
      this.store.setState({ error: message(e) });
    }
  }
  async create(projectId: string | null, source?: MindmapDocument, recoveryOf: string | null = null) {
    if (this.get()?.composing || this.store.getState().closing) return;
    this.openSequence++;
    const d = source
      ? importDocument({ format: 'mosaicmind-mindmap', formatVersion: 1, document: source }, projectId)
      : newDocument(projectId);
    if (source) d.title = `${source.title.slice(0, 190)} · 副本`;
    const s = this.session(d, 0);
    s.recoveryOf = recoveryOf;
    s.view.selection = [d.rootId];
    this.install(s);
    await this.save(d.id);
    if (this.get(d.id)?.revision) await this.repository.view(d.id);
    return d.id;
  }
  /** External creation never activates or replaces an existing editor session. */
  async createExternal(intent: Intent, permitted: () => boolean) {
    const d = validateDocument(intent.value.snapshot);
    if (intent.value.kind !== 'create' || this.store.getState().closing || !permitted()) throw Error('permission_denied');
    const prior = await this.repository.receipt(intent);
    if (prior) return prior;
    if (!permitted()) throw Error('permission_denied');
    if (!this.get(d.id)) {
      const session = { ...this.session(d, 0), sessionId: intent.value.sessionId };
      if (this.retainedBytes(session) > this.sessionBudgetBytes) throw Error('budget_exceeded');
      this.install(session, false);
    }
    const s = this.get(d.id)!;
    if (s.revision !== 0 || s.sessionId !== intent.value.sessionId || s.version !== intent.value.localVersion || s.composing || s.edit ||
      JSON.stringify(s.document) !== JSON.stringify(d) || s.pending && s.pending.requestHash !== intent.requestHash) throw Error('version_conflict');
    this.externalGuards.set(intent.value.operationId, permitted);
    this.put(d.id, { pending: intent, phase: 'dirty' });
    await this.checkpoint(d.id);
    if (!permitted()) throw Error('permission_denied');
    await this.save(d.id);
    return this.repository.receipt(intent);
  }
  async saveExternal(intent: Intent, permitted: () => boolean) {
    const r = intent.value;
    const prior = await this.repository.receipt(intent);
    if (prior) return prior;
    const s = this.get(r.mapId);
    if (!s || s.sessionId !== r.sessionId || s.version !== r.localVersion || s.revision !== r.expectedRevision ||
      s.composing || s.edit || s.phase === 'conflict' || s.phase === 'recoveryHold' && s.pending?.requestHash !== intent.requestHash ||
      JSON.stringify(s.document) !== JSON.stringify(r.snapshot) || s.pending && s.pending.requestHash !== intent.requestHash)
      throw Error('version_conflict');
    this.externalGuards.set(r.operationId, permitted);
    this.put(r.mapId, { pending: intent, phase: 'dirty' });
    await this.checkpoint(r.mapId);
    if (!permitted()) throw Error('permission_denied');
    await this.save(r.mapId);
    return this.repository.receipt(intent);
  }
  visible(id = this.store.getState().activeId): MindmapDocument | null {
    const s = this.get(id);
    if (!s) return null;
    return s.edit
      ? {
          ...s.document,
          topics: s.document.topics.map((t) => (t.id === s.edit!.topicId ? { ...t, text: s.edit!.text } : t)),
        }
      : s.document;
  }
  canEdit(id = this.store.getState().activeId) {
    const s = this.get(id);
    return !!s && !s.deletedAt && !s.composing && !this.store.getState().closing;
  }
  moveFromSnapshot(snapshot: MindmapDocument, command: Extract<Command, { type: 'move' }>) {
    // Drag previews belong to one active document snapshot, never a later map or edit.
    const s = this.get();
    if (!s || s.document !== snapshot || s.document.id !== snapshot.id) return false;
    return this.command(command, null, snapshot.id);
  }
  command(command: Command, key: string | null = null, id = this.store.getState().activeId, textInput = false) {
    const s = this.get(id);
    if (!s || !id || s.deletedAt || this.store.getState().closing || (s.composing && !textInput) || s.edit)
      return false;
    try {
      const evaluate = (document: MindmapDocument, command: Command): MindmapDocument => {
      if (command.type === 'batch') return command.commands.reduce((document, command) => evaluate(document, command), document);
      let next = applyCommand(document, command);
      if (command.type === 'document' && command.patch.layout === 'free' && document.layout !== 'free') {
        const styles = styleResolver(document);
        const measured =
          this.measurements.get(id) ??
          document.topics.map((t) => ({ ...t, width: styles.resolve(t).width, height: 64 }));
        const result = computeLayout({
          mapId: id,
          sessionId: s.sessionId,
          localVersion: s.version,
          requestId: 0,
          measurementVersion: 0,
          layout: document.layout,
          gap: document.gap,
          topics: measured.map((t) => ({ ...t, collapsed: false })),
        });
        next = applyCommand(next, { type: 'positions', positions: result.positions });
      }
      return next;
      };
      const next = validateDocument(evaluate(s.document, command));
      const nextJson = JSON.stringify(next),
        previousJson = JSON.stringify(s.document);
      if (nextJson === previousJson) return true;
      this.snapshotBytes.set(next, nextJson.length * 2);
      this.snapshotBytes.set(s.document, previousJson.length * 2);
      let history = s.history;
      const now = Date.now();
      if (!key || s.historyKey !== key || now - s.historyTime > 700) history = [...history, s.document];
      let bytes = this.historyBytes(history);
      while (history.length > 1 && (history.length > 100 || bytes > 32 * 1024 * 1024)) {
        bytes -= (this.snapshotBytes.get(history[0]!) ?? 0) + 2;
        history = history.slice(1);
      }
      this.put(id, {
        document: next,
        endpointEdit: null,
        relationReveal: null,
        relationId: next.relationships.some((r) => r.id === s.relationId) ? s.relationId : null,
        navigationCollapsed: {},
        version: s.version + 1,
        generation: s.generation + 1,
        history,
        future: [],
        historyKey: key,
        historyTime: now,
        phase: ['unknown', 'conflict', 'recoveryHold'].includes(s.phase) ? s.phase : 'dirty',
        error: ['unknown', 'conflict', 'recoveryHold'].includes(s.phase) ? s.error : null,
      });
      this.schedule(id);
      return true;
    } catch (e) {
      this.put(id, { error: message(e) });
      return false;
    }
  }
  history(redo: boolean) {
    const s = this.get(),
      id = s?.document.id;
    if (!s || !id || !this.canEdit() || s.edit) return;
    const stack = redo ? s.future : s.history,
      next = stack.at(-1);
    if (!next) return;
    this.put(id, {
      document: next,
      endpointEdit: null,
      relationReveal: null,
      relationId: next.relationships.some((r) => r.id === s.relationId) ? s.relationId : null,
      navigationCollapsed: {},
      history: redo ? [...s.history, s.document] : s.history.slice(0, -1),
      future: redo ? s.future.slice(0, -1) : [...s.future, s.document],
      version: s.version + 1,
      generation: s.generation + 1,
      historyKey: null,
      phase: ['unknown', 'conflict', 'recoveryHold'].includes(s.phase) ? s.phase : 'dirty',
    });
    this.schedule(id);
  }
  beginEdit(topicId: string) {
    const s = this.get();
    if (!s || !this.canEdit()) return;
    if (s.edit) this.finishEdit(true);
    const text = s.document.topics.find((t) => t.id === topicId)?.text;
    if (text !== undefined) this.put(s.document.id, { edit: { topicId, text }, generation: s.generation + 1 });
  }
  addRelative(kind: 'child' | 'sibling', fromEdit = false) {
    const s = this.get();
    if (!s || !this.canEdit()) return false;
    const topicId = fromEdit ? s.edit?.topicId : s.view.selection[0];
    const topic = s.document.topics.find((t) => t.id === topicId);
    const gestureKey = s.edit && fromEdit ? `relative:${uid()}` : null;
    if (!topic || (s.edit && (!fromEdit || !this.finishEdit(true, gestureKey)))) return false;
    const parentId = kind === 'child' || topic.role === 'main' ? topic.id : topic.parentId;
    const before = new Set(s.document.topics.map((t) => t.id));
    if (
      !this.command(
        {
          type: 'add',
          parentId,
          ...(kind === 'sibling' && topic.role !== 'main' ? { afterId: topic.id } : {}),
        },
        gestureKey,
      )
    )
      return false;
    const added = this.get()!.document.topics.find((t) => !before.has(t.id))!;
    this.select([added.id]);
    this.beginEdit(added.id);
    return true;
  }
  /** Structure mode Shift+Tab: promote the edited (or selected) topic one level in a single undo step. */
  levelUpEdit() {
    const s = this.get();
    if (!s || !this.canEdit()) return false;
    const topicId = s.edit?.topicId ?? s.view.selection[0];
    if (!topicId) return false;
    const gestureKey = s.edit ? `relative:${uid()}` : null;
    if (s.edit && !this.finishEdit(true, gestureKey)) return false;
    const move = structureMove(this.get()!.document, [topicId], 'levelUp');
    return !!move && this.command(move, gestureKey);
  }
  input(text: string) {
    const s = this.get();
    if (s?.edit && text.length <= 4096) {
      this.put(s.document.id, { edit: { ...s.edit, text }, generation: s.generation + 1 });
      this.schedule(s.document.id);
    }
  }
  composition(value: boolean) {
    const s = this.get();
    if (s) {
      this.put(s.document.id, { composing: value });
      if (!value) this.schedule(s.document.id);
    }
  }
  finishEdit(commit: boolean, gestureKey: string | null = null) {
    const s = this.get();
    if (!s?.edit || s.composing) return false;
    const edit = s.edit;
    this.put(s.document.id, { edit: null, generation: s.generation + 1 });
    if (commit) this.command({ type: 'topics', ids: [edit.topicId], patch: { text: edit.text } }, gestureKey);
    this.schedule(s.document.id);
    return true;
  }
  startEndpoint(relationId: string, end: EndpointEdit['end']) {
    const s = this.get(),
      r = s?.document.relationships.find((r) => r.id === relationId);
    if (!s || !r || !this.canEdit() || s.edit) return false;
    this.put(s.document.id, {
      relationId,
      relationReveal: null,
      endpointEdit: {
        relationId,
        end,
        candidateId: r[end],
        document: s.document,
        folds: s.navigationCollapsed,
        sessionId: s.sessionId,
      },
    });
    return true;
  }
  endpointDraft() {
    const s = this.get(),
      draft = s?.endpointEdit;
    return s &&
      draft &&
      draft.document === s.document &&
      draft.folds === s.navigationCollapsed &&
      draft.sessionId === s.sessionId &&
      s.relationId === draft.relationId
      ? draft
      : null;
  }
  endpointPreview(): { relationship: Relationship; error: string | null } | null {
    const s = this.get(),
      draft = this.endpointDraft();
    const r = s?.document.relationships.find((r) => r.id === draft?.relationId);
    if (!s || !r || !draft) return null;
    const relationship = { ...r, [draft.end]: draft.candidateId };
    return { relationship, error: endpointError(s.document, relationship) };
  }
  previewEndpoint(candidateId: string, expected = this.endpointDraft()) {
    const s = this.get(),
      draft = this.endpointDraft();
    if (!s || !draft || expected !== draft) return false;
    this.put(s.document.id, { endpointEdit: { ...draft, candidateId } });
    return true;
  }
  commitEndpoint(expected = this.endpointDraft()) {
    const draft = this.endpointDraft(),
      preview = this.endpointPreview();
    if (!draft || expected !== draft || !preview || preview.error) return false;
    const committed = this.command({ type: 'relationship', relationship: preview.relationship });
    if (committed) this.revealRelationship(draft.relationId);
    return committed;
  }
  cancelEndpoint() {
    const s = this.get();
    if (s?.endpointEdit) this.put(s.document.id, { endpointEdit: null });
  }
  revealRelationship(id: string) {
    const s = this.get(),
      r = s?.document.relationships.find((r) => r.id === id);
    if (!s || !r || s.composing || s.edit || this.store.getState().closing) return false;
    this.search.close();
    const byId = new Map(s.document.topics.map((t) => [t.id, t]));
    const folds = { ...s.navigationCollapsed };
    for (const endpoint of [r.sourceId, r.targetId]) {
      let parent = byId.get(endpoint)?.parentId;
      while (parent) {
        folds[parent] = false;
        parent = byId.get(parent)!.parentId;
      }
    }
    this.put(s.document.id, {
      endpointEdit: null,
      relationId: id,
      navigationCollapsed: folds,
      relationReveal: { id, token: uid() },
      view: { ...s.view, selection: [], outline: false, inspector: true },
    });
    this.persistView(s.document.id);
    return true;
  }
  navigationFold(topicId: string, collapsed: boolean) {
    const s = this.get();
    if (!s || s.composing || s.edit || this.store.getState().closing) return;
    this.put(s.document.id, {
      endpointEdit: null,
      relationReveal: null,
      navigationCollapsed: { ...s.navigationCollapsed, [topicId]: collapsed },
    });
  }
  select(ids: string[], relationId: string | null = null) {
    const s = this.get();
    if (s) {
      this.put(s.document.id, {
        view: { ...s.view, selection: ids },
        relationId,
        endpointEdit: null,
        relationReveal: null,
      });
      this.persistView(s.document.id);
    }
  }
  view(patch: Partial<ViewState>) {
    const s = this.get();
    if (s) {
      this.put(s.document.id, { view: { ...s.view, ...patch } });
      this.persistView(s.document.id);
    }
  }
  mode(value: boolean) {
    const s = this.get();
    if (s) this.put(s.document.id, { operationMode: value });
  }
  private persistView(id: string) {
    clearTimeout(this.viewTimers.get(id));
    this.viewTimers.set(
      id,
      setTimeout(() => {
        this.viewTimers.delete(id);
        const s = this.get(id);
        if (s?.revision) {
          const job = this.repository.view(id, s.view).catch((e) => {
            this.put(id, { error: message(e) });
            throw e;
          });
          this.views.set(id, job);
          void job.catch(() => undefined);
        }
      }, 400),
    );
  }
  private schedule(id: string) {
    if (this.disposed) return;
    clearTimeout(this.checkpointTimers.get(id));
    this.checkpointTimers.set(
      id,
      setTimeout(() => {
        this.checkpointTimers.delete(id);
        void this.checkpoint(id).catch((e) => this.put(id, { error: message(e) }));
      }, 750),
    );
    clearTimeout(this.saveTimers.get(id));
    this.saveTimers.set(
      id,
      setTimeout(() => {
        this.saveTimers.delete(id);
        const s = this.get(id);
        if (s && !s.edit && !s.composing && !['unknown', 'conflict', 'recoveryHold'].includes(s.phase))
          void this.save(id);
      }, 600),
    );
  }
  async checkpoint(id: string) {
    const s = this.get(id);
    if (!s) return;
    const record: Checkpoint = structuredClone({
      sessionId: s.sessionId,
      recoveryOf: s.recoveryOf ?? null,
      generation: s.generation,
      document: s.document,
      baseline: s.baseline,
      revision: s.revision,
      version: s.version,
      savedVersion: s.savedVersion,
      pending: s.pending,
      edit: s.edit,
      deletedAt: s.deletedAt,
      view: s.view,
    });
    const previous = this.journals.get(id) ?? Promise.resolve();
    const job = previous.catch(() => undefined).then(() => this.repository.checkpoint(record));
    this.journals.set(id, job);
    await job;
  }
  private accept(s: MindmapSession, intent: Intent, receipt: Receipt) {
    const req = intent.value;
    if (
      receipt.operationId !== req.operationId ||
      receipt.requestHash !== intent.requestHash ||
      receipt.mapId !== req.mapId ||
      receipt.localVersion !== req.localVersion ||
      receipt.revision !== req.expectedRevision + 1
    )
      throw Error('回执身份不符，保留原请求待核实。');
    s.revision = receipt.revision;
    s.baseline = req.snapshot;
    s.savedVersion = req.localVersion;
    s.pending = null;
    s.deletedAt = receipt.deletedAt;
  }
  isSaving(id: string) { return this.saves.has(id); }
  async restoreVersion(intent: Intent) {
    const r = intent.value, s = this.get();
    if (!s || r.kind !== 'history' || s.document.id !== r.mapId || s.sessionId !== r.sessionId ||
      s.phase !== 'saved' || this.saves.has(r.mapId) || s.pending || s.edit || s.composing || s.deletedAt || this.store.getState().closing ||
      s.version !== s.savedVersion || r.localVersion !== s.version + 1 || r.expectedRevision !== s.revision)
      throw Error('stale_preview：当前会话不允许恢复');
    let history = [...s.history, s.document];
    while (history.length > 1 && (history.length > 100 || this.historyBytes(history) > 32 * 1024 * 1024)) history = history.slice(1);
    this.put(r.mapId, { document: r.snapshot, version: r.localVersion, generation: s.generation + 1,
      pending: intent, phase: 'dirty', history, future: [], historyKey: null,
      endpointEdit: null, relationReveal: null, navigationCollapsed: {},
      view: { ...s.view, selection: s.view.selection.filter((id) => r.snapshot.topics.some((t) => t.id === id)) } });
    return this.save(r.mapId);
  }
  save(id = this.store.getState().activeId, kind: 'save' | 'trash' | 'restore' = 'save'): Promise<boolean> {
    if (!id) return Promise.resolve(true);
    const running = this.saves.get(id);
    if (running) return running;
    const job = this.doSave(id, kind).finally(() => {
      this.saves.delete(id);
      const s = this.get(id);
      if (s?.phase === 'dirty') this.schedule(id);
    });
    this.saves.set(id, job);
    return job;
  }
  private async doSave(id: string, kind: 'save' | 'trash' | 'restore'): Promise<boolean> {
    let s = this.get(id);
    if (!s) return true;
    if (s.composing || s.phase === 'recoveryHold' || s.phase === 'conflict') {
      await this.checkpoint(id);
      return false;
    }
    if (s.edit) {
      if (this.store.getState().activeId !== id || !this.finishEdit(true)) {
        await this.checkpoint(id);
        return false;
      }
      s = this.get(id)!;
    }
    if (!s.pending && s.version === s.savedVersion && kind === 'save') return true;
    try {
      if (!s.pending) {
        const version = s.version,
          snapshot = structuredClone(s.document),
          revision = s.revision;
        const intent = await makeIntent({
          operationId: uid(),
          mapId: id,
          sessionId: s.sessionId,
          localVersion: version,
          expectedRevision: revision,
          kind: revision ? kind : 'create',
          snapshot,
        });
        this.put(id, { pending: intent, generation: this.get(id)!.generation + 1 });
      }
      const intent = this.get(id)!.pending!;
      this.put(id, { phase: 'saving', error: null });
      await this.checkpoint(id);
      const prior = await this.repository.receipt(intent);
      if (!prior && this.externalGuards.get(intent.value.operationId)?.() === false) throw Error('permission_denied');
      const receipt = prior ?? (await this.repository.commit(intent));
      const latest = { ...this.get(id)! };
      this.accept(latest, intent, receipt);
      this.externalGuards.delete(intent.value.operationId);
      latest.generation++;
      latest.phase = latest.version === latest.savedVersion && !latest.edit ? 'saved' : 'dirty';
      latest.error = null;
      this.put(id, latest);
      await this.checkpoint(id);
      if (this.get(id)!.phase === 'saved' && !latest.recoveryOf)
        await this.repository.clearCheckpoint(latest.sessionId, latest.generation);
      if (this.get(id)!.phase === 'saved' && latest.recoveryOf) await this.finishRecoveryCopy(id);
      this.store.setState((st) => ({ listVersion: st.listVersion + 1 }));
      return this.get(id)!.phase === 'saved';
    } catch (e) {
      const error = message(e);
      this.put(id, {
        phase: /conflict|version_expired|stale_preview/.test(error) ? 'conflict' : this.get(id)?.pending ? 'unknown' : 'error',
        error,
      });
      try {
        await this.checkpoint(id);
      } catch {
        /* original checkpoint remains */
      }
      return false;
    }
  }
  async recover(id: string, copy: boolean) {
    const s = this.get(id);
    if (!s || (s.phase !== 'recoveryHold' && s.phase !== 'conflict')) return;
    if (copy) {
      const existing = Object.values(this.store.getState().sessions).find(
        (candidate) => candidate.recoveryOf === s.sessionId,
      );
      const result = existing?.document.id ?? (await this.create(s.document.projectId, this.visible(id)!, s.sessionId));
      if (existing) {
        this.store.setState({ activeId: existing.document.id });
        if (existing.phase === 'recoveryHold')
          this.put(existing.document.id, { phase: existing.pending ? 'unknown' : 'dirty' });
        await this.save(existing.document.id);
      }
      if (!result || this.get(result)?.phase !== 'saved') return;
      await this.finishRecoveryCopy(result);
      return;
    }
    const current = await this.repository.load(id);
    if ((current?.revision ?? 0) !== s.revision || current?.deletedAt) {
      this.put(id, { error: '原图已更新或删除，请恢复为安全副本。' });
      return;
    }
    this.put(id, { phase: s.pending ? 'unknown' : 'dirty', error: null });
    this.store.setState((st) => ({ activeId: id, recovered: st.recovered.filter((x) => x !== id) }));
    await this.save(id);
    if (this.get(id)?.phase === 'saved') await this.finishRecoveryCopy(id);
  }
  private async finishRecoveryCopy(id: string) {
    const target = this.get(id);
    if (!target?.recoveryOf || target.phase !== 'saved') return;
    const source = Object.values(this.store.getState().sessions).find((s) => s.sessionId === target.recoveryOf);
    if (source) {
      await this.repository.clearCheckpoint(source.sessionId, source.generation);
      this.remove(source.document.id);
    }
    await this.repository.clearCheckpoint(target.sessionId, target.generation);
    this.put(id, { recoveryOf: null });
    this.store.setState((st) => ({ recovered: st.recovered.filter((value) => value !== id) }));
  }
  private remove(id: string) {
    const st = this.store.getState(),
      sessions = { ...st.sessions };
    delete sessions[id];
    this.measurements.delete(id);
    for (const timers of [this.saveTimers, this.checkpointTimers, this.viewTimers]) {
      clearTimeout(timers.get(id));
      timers.delete(id);
    }
    this.journals.delete(id);
    this.views.delete(id);
    this.store.setState({
      sessions,
      activeId: st.activeId === id ? null : st.activeId,
      recovered: st.recovered.filter((x) => x !== id),
    });
  }
  async close() {
    const s = this.get();
    if (!s || s.composing) return;
    if (!(await this.save(s.document.id))) return;
    await this.checkpoint(s.document.id);
    await this.repository.clearCheckpoint(s.sessionId, this.get(s.document.id)!.generation);
    this.measurements.delete(s.document.id); // Derived geometry can be rebuilt; document and undo remain intact.
    this.store.setState({ activeId: null }); /* closed sessions retain in-memory history */
  }
  async recycle(id: string, revision: number, restore = false) {
    if (!this.get(id)) await this.open(id);
    const s = this.get(id);
    if (!s || s.revision !== revision || s.composing) return false;
    if (!restore && !(await this.save(id))) return false;
    return this.save(id, restore ? 'restore' : 'trash');
  }
  async flush(): Promise<boolean> {
    this.store.setState({ closing: true });
    const ids = Object.keys(this.store.getState().sessions);
    // Commit each input before setting the edit gate; composing inputs are checkpointed and block close.
    this.store.setState({ closing: false });
    for (const id of ids) {
      const s = this.get(id);
      if (s?.edit && !s.composing) {
        const activeId = this.store.getState().activeId;
        this.store.setState({ activeId: id });
        this.finishEdit(true);
        this.store.setState({ activeId });
      }
    }
    this.store.setState({ closing: true });
    let ok = true;
    const results = await Promise.allSettled(
      ids.map(async (id) => {
        const s = this.get(id)!;
        let result = !s.composing && !['conflict', 'recoveryHold'].includes(s.phase);
        if (result) {
          await this.save(id);
          const after = this.get(id)!;
          if (after.phase === 'dirty') await this.save(id);
          result = this.get(id)!.phase === 'saved';
        }
        await this.checkpoint(id);
        const latest = this.get(id)!;
        if (result) await this.repository.clearCheckpoint(latest.sessionId, latest.generation);
        await this.repository.view(id, latest.view);
        return result;
      }),
    );
    for (const r of results) if (r.status === 'rejected' || !r.value) ok = false;
    for (const r of await Promise.allSettled([...this.blockers.values()].map((flush) => flush())))
      if (r.status === 'rejected' || !r.value) ok = false;
    this.store.setState({ closing: false });
    return ok;
  }
  dispose() {
    this.versions.dispose();
    this.search.dispose();
    this.disposed = true;
    for (const timers of [this.saveTimers, this.checkpointTimers, this.viewTimers])
      for (const timer of timers.values()) clearTimeout(timer);
  }
}
