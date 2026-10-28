import { createStore } from 'zustand/vanilla';
import type { MindmapWorkspace } from './workspace';
import type { MindmapDocument } from './domain';

export const EMPTY_SEARCH_FOLDS: Record<string, boolean> = {};
export interface SearchOptions {
  notes: boolean;
  caseSensitive: boolean;
}
export interface SearchState extends SearchOptions {
  open: boolean;
  mapId: string | null;
  sessionId: string | null;
  version: number;
  requestId: number;
  query: string;
  phase: 'idle' | 'searching' | 'ready' | 'cancelled' | 'error';
  ids: string[];
  active: number;
  processed: number;
  total: number;
  error: string | null;
  folds: Record<string, boolean>;
}
/** Literal substring, no normalization/regex/tokenization. One result per topic, document order. */
export async function findTopics(
  document: MindmapDocument,
  query: string,
  options: SearchOptions,
  signal: AbortSignal,
  progress: (processed: number) => void = () => {},
) {
  const needle = options.caseSensitive ? query : query.toLowerCase();
  const ids: string[] = [];
  let slice = performance.now();
  for (let i = 0; i < document.topics.length; i++) {
    if (signal.aborted) return null;
    const t = document.topics[i]!;
    const matches = (text: string) => (options.caseSensitive ? text : text.toLowerCase()).includes(needle);
    if (needle && (matches(t.text) || (options.notes && matches(t.note)))) ids.push(t.id);
    // Yield to input/cancel/IME, also on fast machines. No worker clone of embedded images.
    if ((i + 1) % 256 === 0 || performance.now() - slice >= 4) {
      progress(i + 1);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      slice = performance.now();
    }
  }
  return signal.aborted ? null : ids;
}
export class MindmapSearch {
  readonly store = createStore<SearchState>(() => ({
    open: false,
    mapId: null,
    sessionId: null,
    version: 0,
    requestId: 0,
    query: '',
    notes: false,
    caseSensitive: false,
    phase: 'idle',
    ids: [],
    active: -1,
    processed: 0,
    total: 0,
    error: null,
    folds: EMPTY_SEARCH_FOLDS,
  }));
  private abort: AbortController | null = null;
  private unsubscribe: () => void;
  constructor(private workspace: MindmapWorkspace) {
    this.unsubscribe = workspace.store.subscribe((state, before) => {
      if (!this.store.getState().open) return;
      const s = workspace.get(),
        old = before.activeId ? before.sessions[before.activeId] : undefined;
      if (!s || s.sessionId !== this.store.getState().sessionId || state.closing) {
        this.close();
        return;
      }
      if (s.document !== old?.document || s.edit !== old?.edit || s.composing !== old?.composing) this.run();
    });
  }
  open() {
    const s = this.workspace.get();
    if (!s || s.composing || this.workspace.store.getState().closing) return false;
    this.store.setState({ open: true, mapId: s.document.id, sessionId: s.sessionId });
    this.run();
    return true;
  }
  query(query: string, options: Partial<SearchOptions> = {}) {
    if (!this.store.getState().open || query.length > 4096) return false;
    this.store.setState({ query, ...options });
    this.run();
    return true;
  }
  cancel() {
    this.abort?.abort();
    this.abort = null;
    this.store.setState((s) => ({ requestId: s.requestId + 1, phase: 'cancelled', ids: [], active: -1, folds: {} }));
  }
  close() {
    this.cancel();
    this.store.setState({ open: false, mapId: null, sessionId: null, query: '', phase: 'idle' });
  }
  private run() {
    this.abort?.abort();
    const s = this.workspace.get(),
      state = this.store.getState();
    const requestId = state.requestId + 1,
      abort = new AbortController();
    this.abort = abort;
    this.store.setState({
      requestId,
      version: s?.version ?? 0,
      ids: [],
      active: -1,
      folds: EMPTY_SEARCH_FOLDS,
      processed: 0,
      total: s?.document.topics.length ?? 0,
      error: null,
      phase: state.query && !s?.composing ? 'searching' : 'idle',
    });
    if (!s || s.composing || !state.query) return;
    const document = this.workspace.visible()!,
      original = s.document,
      edit = s.edit;
    const valid = () => {
      const current = this.workspace.get();
      return (
        !abort.signal.aborted &&
        this.store.getState().requestId === requestId &&
        current?.sessionId === s.sessionId &&
        current.document === original &&
        current.version === s.version &&
        current.edit === edit &&
        !current.composing
      );
    };
    void findTopics(document, state.query, state, abort.signal, (processed) => {
      if (valid()) this.store.setState({ processed });
    })
      .then((ids) => {
        if (!ids || !valid()) return;
        this.store.setState({ ids, phase: 'ready', processed: document.topics.length });
        // Computing results does not move selection, viewport or input focus. Navigation is explicit.
      })
      .catch((error) => {
        if (valid()) this.store.setState({ phase: 'error', error: String(error) });
      });
  }
  activate(index: number, requestId = this.store.getState().requestId) {
    const state = this.store.getState(),
      s = this.workspace.get();
    if (
      requestId !== state.requestId ||
      state.phase !== 'ready' ||
      !s ||
      s.sessionId !== state.sessionId ||
      s.version !== state.version ||
      s.composing ||
      s.edit ||
      !state.ids[index]
    )
      return false;
    const byId = new Map(s.document.topics.map((t) => [t.id, t])),
      folds: Record<string, boolean> = {};
    let parent = byId.get(state.ids[index]!)?.parentId;
    while (parent) {
      folds[parent] = false;
      parent = byId.get(parent)?.parentId;
    }
    this.store.setState({ active: index, folds });
    return true;
  }
  next(delta: number) {
    const s = this.store.getState();
    return this.activate(
      s.active < 0 ? (delta > 0 ? 0 : s.ids.length - 1) : (s.active + delta + s.ids.length) % s.ids.length,
    );
  }
  dispose() {
    this.close();
    this.unsubscribe();
  }
}
