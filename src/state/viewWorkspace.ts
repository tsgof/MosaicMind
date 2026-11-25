import { createStore } from 'zustand/vanilla';
import { graphFiltersSchema, selectionStateSchema, type GraphFilters, type NeighborhoodPage, type SelectionState, type ViewKind } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';

export interface ViewWorkspaceState {
  projectId: string | null;
  view: ViewKind;
  focusEntityId: string | null;
  selection: SelectionState;
  filters: GraphFilters;
  neighborhood: NeighborhoodPage | null;
  loading: boolean;
  error: string | null;
  setProject(projectId: string | null): Promise<void>;
  setView(view: ViewKind): void;
  focus(entityId: string | null, depth?: 1 | 2): Promise<void>;
  setFilters(filters: GraphFilters): Promise<void>;
  select(selection: SelectionState): void;
  loadMore(): Promise<void>;
  loadMoreRelations(): Promise<void>;
  clearError(): void;
  registerFlush(key: string, callback: () => Promise<void>): () => void;
  flushPending(): Promise<void>;
}

const emptySelection: SelectionState = { entityIds: [], relationIds: [], assetIds: [], eventIds: [] };
const emptyFilters: GraphFilters = { entityKinds: [], relationKinds: [], minConfidence: null, confirmation: ['confirmed', 'edited'], sourceTypes: [] };

export function createViewWorkspaceStore(repository: Pick<ExplorerRepository, 'listNeighborhood'>) {
  let requestVersion = 0;
  let currentDepth: 1 | 2 = 1;
  const flushers = new Map<string, () => Promise<void>>();
  return createStore<ViewWorkspaceState>((set, get) => ({
    projectId: null,
    view: 'notes',
    focusEntityId: null,
    selection: emptySelection,
    filters: emptyFilters,
    neighborhood: null,
    loading: false,
    error: null,
    setProject: async projectId => {
      requestVersion += 1;
      set({ projectId, focusEntityId: null, selection: emptySelection, neighborhood: null, error: null });
    },
    setView: view => set({ view }),
    focus: async (entityId, depth = 1) => {
      requestVersion += 1;
      const request = requestVersion;
      currentDepth = depth;
      set({ focusEntityId: entityId, selection: entityId ? { ...emptySelection, entityIds: [entityId] } : emptySelection, neighborhood: null, loading: !!entityId, error: null });
      if (!entityId) return;
      try {
        const page = await repository.listNeighborhood(get().projectId, entityId, depth, get().filters);
        if (request === requestVersion) set({ neighborhood: page, loading: false });
      } catch (error) {
        if (request === requestVersion) set({ loading: false, error: error instanceof Error ? error.message : '无法读取实体邻域。' });
      }
    },
    setFilters: async filters => {
      const parsed = graphFiltersSchema.parse(filters);
      set({ filters: parsed });
      const focusId = get().focusEntityId;
      if (focusId) await get().focus(focusId, currentDepth);
    },
    select: selection => set({ selection: selectionStateSchema.parse(selection) }),
    loadMore: async () => {
      const { neighborhood, focusEntityId, projectId, filters, loading } = get();
      if (!neighborhood?.nextCursor || !focusEntityId || loading) return;
      const request = ++requestVersion;
      set({ loading: true, error: null });
      try {
        const page = await repository.listNeighborhood(projectId, focusEntityId, currentDepth, filters, { cursor: neighborhood.nextCursor, entityIds: neighborhood.entities.map(entity => entity.id) });
        if (request === requestVersion) set({ neighborhood: {
          ...page,
          nextRelationCursor: neighborhood.nextRelationCursor,
          entities: [...neighborhood.entities, ...page.entities],
          relations: [...neighborhood.relations, ...page.relations.filter(item => !neighborhood.relations.some(previous => previous.id === item.id))],
          evidence: [...neighborhood.evidence, ...page.evidence.filter(item => !neighborhood.evidence.some(previous => previous.id === item.id))],
        }, loading: false });
      } catch (error) {
        if (request === requestVersion) set({ loading: false, error: error instanceof Error ? error.message : '无法继续加载实体邻域。' });
      }
    },
    loadMoreRelations: async () => {
      const { neighborhood, focusEntityId, projectId, filters, loading } = get();
      if (!neighborhood?.nextRelationCursor || !focusEntityId || loading) return;
      const request = ++requestVersion;
      set({ loading: true, error: null });
      try {
        const page = await repository.listNeighborhood(projectId, focusEntityId, currentDepth, filters, { relationCursor: neighborhood.nextRelationCursor, entityIds: neighborhood.entities.map(entity => entity.id) });
        if (request === requestVersion) set({ neighborhood: {
          ...neighborhood,
          entities: [...neighborhood.entities, ...page.entities.filter(item => !neighborhood.entities.some(previous => previous.id === item.id))],
          relations: [...neighborhood.relations, ...page.relations.filter(item => !neighborhood.relations.some(previous => previous.id === item.id))],
          evidence: [...neighborhood.evidence, ...page.evidence.filter(item => !neighborhood.evidence.some(previous => previous.id === item.id))],
          nextRelationCursor: page.nextRelationCursor,
        }, loading: false });
      } catch (error) {
        if (request === requestVersion) set({ loading: false, error: error instanceof Error ? error.message : '无法继续加载关系邻域。' });
      }
    },
    clearError: () => set({ error: null }),
    registerFlush: (key, callback) => {
      flushers.set(key, callback);
      return () => { if (flushers.get(key) === callback) flushers.delete(key); };
    },
    flushPending: async () => {
      const results = await Promise.allSettled([...flushers.values()].map(flush => Promise.resolve().then(flush)));
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failures.length) throw new AggregateError(failures.map(result => result.reason), 'View flush failed');
    },
  }));
}

export type ViewWorkspaceStore = ReturnType<typeof createViewWorkspaceStore>;
