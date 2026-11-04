import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Graph from 'graphology';
import type Sigma from 'sigma';
import { ReactFlow, Background, Controls, type Edge, type Node, useEdgesState, useNodesState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Circle, Focus, GitBranch, Group, LoaderCircle, Maximize2, Plus, Redo2, RotateCcw, Search, Trash2, Undo2, WandSparkles, ZoomIn, ZoomOut } from 'lucide-react';
import type { ExplorerEntity, ExplorerRelation, ExplorerTimelineEvent, LayoutPreview, MindmapNodeLayout, MindmapNodeLayoutInput, NodeLayoutState, ViewKind } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import type { ViewWorkspaceStore } from '../state/viewWorkspace';
import { projectMindmapTreeRelations } from '../domain/explorerLayout';
import { useStore } from 'zustand';
import { CanvasView } from './CanvasView';
import { TimelineView } from './TimelineView';
import { useExplorerHistory } from '../state/useExplorerHistory';
import { markdownSettings } from '../editor/markdownSettings';
import { runLayoutTask } from '../domain/layoutTask';
import { shouldCreateStructureNodeOnTab } from './structureKeyboard';

interface KnowledgeViewsProps {
  view: ViewKind;
  projectId: string | null | undefined;
  repository: ExplorerRepository;
  store: ViewWorkspaceStore;
  onEntitySelect(entity: ExplorerEntity): void;
  onRelationSelect(relation: ExplorerRelation): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
  onCreateNote?(): Promise<{ id: string } | null>;
}

function GraphView({ repository, store, projectId, onEntitySelect, onRelationSelect }: Omit<KnowledgeViewsProps, 'view'>) {
  const state = useStore(store);
  const container = useRef<HTMLDivElement>(null);
  const sigma = useRef<Sigma | null>(null);
  const [engine, setEngine] = useState<'webgl' | 'list'>('webgl');
  const [search, setSearch] = useState('');
  const [entityKind, setEntityKind] = useState('');
  const [relationKind, setRelationKind] = useState('');
  const [minConfidence, setMinConfidence] = useState('');
  const [confirmation, setConfirmation] = useState('confirmed,edited');
  const [sourceType, setSourceType] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(null);
  const [selectedGraphIds, setSelectedGraphIds] = useState<string[]>([]);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [clustered, setClustered] = useState(false);
  const selectedGraphIdsRef = useRef(selectedGraphIds);
  const clusteredRef = useRef(clustered);
  selectedGraphIdsRef.current = selectedGraphIds;
  clusteredRef.current = clustered;
  const graphRef = useRef<Graph | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const entities = useMemo(() => state.neighborhood?.entities ?? [], [state.neighborhood?.entities]);
  const relations = useMemo(() => state.neighborhood?.relations ?? [], [state.neighborhood?.relations]);
  const nodeMap = useMemo(() => new Map(entities.map(entity => [entity.id, entity])), [entities]);
  const positionGraphNodes = useCallback((graph: Graph, clusteredLayout: boolean) => {
    const sorted = [...entities].sort((a, b) => a.id.localeCompare(b.id));
    const radius = Math.max(1.2, Math.min(3.6, sorted.length / 24));
    if (!clusteredLayout) {
      sorted.forEach((entity, index) => {
        const angle = (Math.PI * 2 * index) / Math.max(1, sorted.length);
        graph.setNodeAttribute(entity.id, 'x', Math.cos(angle) * radius);
        graph.setNodeAttribute(entity.id, 'y', Math.sin(angle) * radius);
      });
      return;
    }
    const groups = new Map<string, ExplorerEntity[]>();
    sorted.forEach(entity => groups.set(entity.kind, [...(groups.get(entity.kind) ?? []), entity]));
    [...groups.entries()].sort(([left], [right]) => left.localeCompare(right)).forEach(([, members], groupIndex, allGroups) => {
      const centerAngle = (Math.PI * 2 * groupIndex) / Math.max(1, allGroups.length);
      const centerX = Math.cos(centerAngle) * radius * 0.62;
      const centerY = Math.sin(centerAngle) * radius * 0.62;
      const localRadius = members.length === 1 ? 0 : Math.min(radius * 0.28, 0.22 + members.length * 0.045);
      members.forEach((entity, index) => {
        const angle = (Math.PI * 2 * index) / Math.max(1, members.length);
        graph.setNodeAttribute(entity.id, 'x', centerX + Math.cos(angle) * localRadius);
        graph.setNodeAttribute(entity.id, 'y', centerY + Math.sin(angle) * localRadius);
      });
    });
  }, [entities]);
  const reload = useCallback(async (focusId: string | null, depth: 1 | 2 = 1) => {
    if (focusId) await store.getState().focus(focusId, depth);
    else {
      const roots = await repository.listEntities(projectId ?? null, search, 100);
      if (roots[0]) await store.getState().focus(roots[0].id, depth);
    }
  }, [repository, store, projectId, search]);

  useEffect(() => {
    if (projectId === undefined) return;
    let alive = true;
    const current = store.getState();
    const initialize = async () => {
      const focusId = current.focusEntityId;
      if (focusId && current.projectId === projectId) await current.focus(focusId, 1);
      else {
        await store.getState().setProject(projectId);
        const roots = await repository.listEntities(projectId, '', 100);
        if (alive && roots[0]) await store.getState().focus(roots[0].id, 1);
      }
    };
    const loadTimer = window.setTimeout(() => { void initialize(); }, 2000);
    return () => { alive = false; if (loadTimer !== undefined) window.clearTimeout(loadTimer); };
  }, [projectId, repository, store]);

  useEffect(() => {
    const root = container.current;
    if (!root || !entities.length) { sigma.current?.kill(); sigma.current = null; return; }
    const graph = new Graph({ multi: true, type: 'directed' });
    entities.forEach(entity => {
      graph.addNode(entity.id, { label: entity.name, x: 0, y: 0, size: entity.id === state.focusEntityId ? 12 : 7, color: entity.id === state.focusEntityId ? '#5bc0a5' : '#78a6db', entityKind: entity.kind });
    });
    positionGraphNodes(graph, clusteredRef.current);
    relations.forEach(relation => {
      if (graph.hasNode(relation.sourceEntityId) && graph.hasNode(relation.targetEntityId)) graph.addEdgeWithKey(relation.id, relation.sourceEntityId, relation.targetEntityId, { label: relation.kind, color: relation.hierarchy ? '#5bc0a5' : '#657179', size: 1.5, relationId: relation.id });
    });
    let cancelled = false;
    let renderer: Sigma | null = null;
    graphRef.current = graph;
    sigma.current?.kill();
    void import('sigma').then(({ default: SigmaRenderer }) => {
      if (cancelled) return;
      try {
        renderer = new SigmaRenderer(graph, root, { settings: { renderEdgeLabels: true, enableEdgeEvents: true, labelRenderedSizeThreshold: 8 }, nodeReducer: (key, data) => {
          if (selectedGraphIdsRef.current.includes(key)) return { ...data, color: '#f0b35b', size: Math.max(data.size, 10) };
          if (!clusteredRef.current) return {};
          const kind = graph.getNodeAttribute(key, 'entityKind') as string;
          const colors: Record<string, string> = { 人物: '#5bc0a5', 地点: '#78a6db', 组织: '#d17ad8', 概念: '#e5a84b', 物品: '#e47b69' };
          return { ...data, color: colors[kind] ?? '#a6b2b8' };
        } });
        renderer.on('clickNode', ({ node }) => {
          const entity = nodeMap.get(node);
          if (entity) { onEntitySelect(entity); void store.getState().focus(entity.id, 1); }
        });
        renderer.on('clickEdge', ({ edge }) => {
          const id = graph.getEdgeAttribute(edge, 'relationId') as string | undefined;
          const relation = relations.find(item => item.id === id);
          if (relation) { setSelectedRelationId(relation.id); onRelationSelect(relation); }
        });
        sigma.current = renderer;
        setEngine('webgl');
      } catch { setEngine('list'); }
    }).catch(() => { if (!cancelled) setEngine('list'); });
    return () => { cancelled = true; renderer?.kill(); if (sigma.current === renderer) sigma.current = null; };
  }, [entities, relations, nodeMap, onEntitySelect, onRelationSelect, positionGraphNodes, state.focusEntityId, store]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    positionGraphNodes(graph, clustered);
    sigma.current?.refresh();
  }, [clustered, entities, positionGraphNodes]);
  useEffect(() => { sigma.current?.refresh(); }, [selectedGraphIds]);

  const selectBox = (end: { x: number; y: number }) => {
    const start = dragStart.current;
    const renderer = sigma.current;
    const graph = graphRef.current;
    if (!start || !renderer || !graph) return;
    const left = Math.min(start.x, end.x); const right = Math.max(start.x, end.x); const top = Math.min(start.y, end.y); const bottom = Math.max(start.y, end.y);
    setSelectedGraphIds([...graph.nodes()].filter(id => { const point = renderer.graphToViewport({ x: graph.getNodeAttribute(id, 'x') as number, y: graph.getNodeAttribute(id, 'y') as number }); return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom; }));
  };

  const applyFilters = () => {
    void store.getState().setFilters({
      ...state.filters,
      entityKinds: entityKind ? [entityKind] : [],
      relationKinds: relationKind ? [relationKind] : [],
      minConfidence: minConfidence ? Number(minConfidence) : null,
      confirmation: confirmation ? confirmation.split(',') as ('confirmed' | 'edited' | 'pending' | 'rejected' | 'undone')[] : [],
      sourceTypes: sourceType ? [sourceType] : [],
    });
  };
  const runSearch = async (value: string) => {
    setSearch(value);
    if (!value.trim()) return;
    const matches = await repository.listEntities(projectId ?? null, value, 100);
    if (matches[0]) { onEntitySelect(matches[0]); await store.getState().focus(matches[0].id, 1); }
  };
  const createRelation = async () => {
    if (selectedGraphIds.length !== 2 || projectId === undefined) return;
    try {
      await repository.createRelation({ projectId: projectId ?? null, sourceEntityId: selectedGraphIds[0]!, targetEntityId: selectedGraphIds[1]!, kind: '关联', confirmation: 'confirmed' });
      await graphHistory.refresh();
      await store.getState().focus(selectedGraphIds[0]!, 1);
    } catch { await reload(state.focusEntityId); }
  };
  const deleteSelectedRelation = async () => {
    const relation = relations.find(item => item.id === selectedRelationId);
    if (!relation) return;
    try { await repository.deleteRelation(projectId ?? null, relation.id, relation.revision); setSelectedRelationId(null); await graphHistory.refresh(); await store.getState().focus(state.focusEntityId, 1); }
    catch { await reload(state.focusEntityId); }
  };
  const graphHistory = useExplorerHistory(repository, projectId, 'project', projectId ?? null);

  return <section className="explorer-view graph-view" aria-label="知识图谱视图">
    <header className="explorer-toolbar">
      <label className="explorer-search"><Search size={15}/><span className="sr-only">搜索实体</span><input value={search} onChange={event => void runSearch(event.target.value)} placeholder="搜索实体"/></label>
      <select aria-label="实体类型筛选" value={entityKind} onChange={event => setEntityKind(event.target.value)}><option value="">所有实体类型</option>{[...new Set(entities.map(item => item.kind))].map(kind => <option key={kind}>{kind}</option>)}</select>
      <select aria-label="关系类型筛选" value={relationKind} onChange={event => setRelationKind(event.target.value)}><option value="">所有关系类型</option>{[...new Set(relations.map(item => item.kind))].map(kind => <option key={kind}>{kind}</option>)}</select>
      <select aria-label="最低置信度" value={minConfidence} onChange={event => setMinConfidence(event.target.value)}><option value="">任意置信度</option><option value="0.5">50% 以上</option><option value="0.8">80% 以上</option><option value="0.95">95% 以上</option></select>
      <select aria-label="关系确认状态" value={confirmation} onChange={event => setConfirmation(event.target.value)}><option value="">全部状态</option><option value="confirmed,edited">已确认</option><option value="pending">待确认</option><option value="rejected">已拒绝</option></select>
      <select aria-label="证据来源类型" value={sourceType} onChange={event => setSourceType(event.target.value)}><option value="">所有来源</option><option value="note">笔记</option><option value="asset">素材</option></select>
      <button type="button" className="icon-button" title="应用筛选" aria-label="应用筛选" onClick={applyFilters}><Focus size={16}/></button>
      <span className="explorer-count">{entities.length} 个实体 · {relations.length} 条关系</span>
      <button type="button" className="icon-button" title="放大图谱" aria-label="放大图谱" onClick={() => void sigma.current?.getCamera().zoomIn({ duration: 180 })}><ZoomIn size={16}/></button>
      <button type="button" className="icon-button" title="缩小图谱" aria-label="缩小图谱" onClick={() => void sigma.current?.getCamera().zoomOut({ duration: 180 })}><ZoomOut size={16}/></button>
      <button type="button" className="icon-button" title="适应画布" aria-label="适应画布" onClick={() => void sigma.current?.getCamera().reset({ duration: 180 })}><Maximize2 size={15}/></button>
      <button type="button" className="icon-button" title={selectionMode ? '退出框选' : '开始框选'} aria-label={selectionMode ? '退出框选' : '开始框选'} aria-pressed={selectionMode} onClick={() => setSelectionMode(value => !value)}><span aria-hidden="true">▧</span></button>
      <button type="button" className="icon-button" title="按实体类型聚类" aria-label="按实体类型聚类" aria-pressed={clustered} onClick={() => setClustered(value => !value)}><Group size={15}/></button>
      <button type="button" className="icon-button" title="创建所选实体间的关系" aria-label="创建关系" disabled={selectedGraphIds.length !== 2} onClick={() => void createRelation()}><Plus size={15}/></button>
      <button type="button" className="icon-button" title="删除所选关系" aria-label="删除关系" disabled={!selectedRelationId} onClick={() => void deleteSelectedRelation()}><Trash2 size={15}/></button>
      <button type="button" className="icon-button" title="撤销知识操作" aria-label="撤销知识操作" disabled={!graphHistory.undoEntries.length} onClick={() => void graphHistory.apply('undo').then(() => reload(state.focusEntityId))}><Undo2 size={15}/></button>
      <button type="button" className="icon-button" title="重做知识操作" aria-label="重做知识操作" disabled={!graphHistory.redoEntries.length} onClick={() => void graphHistory.apply('redo').then(() => reload(state.focusEntityId))}><Redo2 size={15}/></button>
      <button type="button" className="icon-button" title="加载第二层邻域" aria-label="加载第二层邻域" onClick={() => void reload(state.focusEntityId, 2)}><Focus size={15}/></button>
      <button type="button" className="icon-button" title="重置焦点" aria-label="重置焦点" onClick={() => void reload(state.focusEntityId, 1)}><RotateCcw size={15}/></button>
    </header>
    {state.error && <p className="explorer-error" role="alert">{state.error}</p>}
    <div className="graph-stage">
      <div ref={container} className="sigma-stage" aria-label="WebGL 知识图谱" data-renderer={engine} onPointerDownCapture={event => { if (!selectionMode || event.button !== 0) return; event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); const rect = event.currentTarget.getBoundingClientRect(); dragStart.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }; setBox({ x: dragStart.current.x, y: dragStart.current.y, width: 0, height: 0 }); }} onPointerMove={event => { if (!selectionMode || !dragStart.current) return; const rect = event.currentTarget.getBoundingClientRect(); const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }; setBox({ x: Math.min(dragStart.current.x, point.x), y: Math.min(dragStart.current.y, point.y), width: Math.abs(point.x - dragStart.current.x), height: Math.abs(point.y - dragStart.current.y) }); }} onPointerUpCapture={event => { if (!selectionMode || !dragStart.current) return; event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }; selectBox(point); dragStart.current = null; setBox(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={event => { dragStart.current = null; setBox(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} />
      {box && <div className="graph-selection-box" style={{ left: box.x, top: box.y, width: box.width, height: box.height }} aria-hidden="true"/>}
      {engine === 'list' && <div className="graph-accessible-list" aria-label="图谱节点列表">{entities.map(entity => <button key={entity.id} type="button" onClick={() => { onEntitySelect(entity); void store.getState().focus(entity.id, 1); }}>{entity.name} · {entity.kind}</button>)}</div>}
      {!entities.length && !state.loading && <div className="graph-empty"><Circle size={18}/><h2>知识图谱等待关系</h2><p>当前项目还没有已确认的关系。</p><button type="button" className="primary-button" disabled={projectId === undefined} onClick={() => void repository.createEntity({ projectId: projectId ?? null, name: '新实体', kind: '概念' }).then(entity => { onEntitySelect(entity); return store.getState().focus(entity.id, 1); })}><Plus size={15}/>创建根实体</button></div>}
      {state.loading && <span className="view-loading"><LoaderCircle size={15}/>正在加载邻域</span>}
      {state.neighborhood?.nextCursor && <button className="load-more" type="button" onClick={() => void store.getState().loadMore()}>继续加载邻近实体</button>}
      {state.neighborhood?.nextRelationCursor && <button className="load-more load-more-relations" type="button" onClick={() => void store.getState().loadMoreRelations()}>继续加载邻近关系</button>}
    </div>
  </section>;
}

interface MindMapNodeData extends Record<string, unknown> { entity: ExplorerEntity; onChoose(entity: ExplorerEntity): void; onCreateChild(entity: ExplorerEntity): void; onCreateSibling(entity: ExplorerEntity): void; onRename(entity: ExplorerEntity, name: string): void; onDelete(entity: ExplorerEntity): void; editing: boolean; onEditing(id: string | null): void; layoutState: NodeLayoutState; revision: number; }

/** 显式结构编辑模式：开启后 Tab 才创建节点（PRODUCT 交互约定），Esc 退出。 */
const structureModeContext = createContext<{ active: boolean; setActive(active: boolean): void }>({ active: false, setActive: () => {} });

function MindMapNode({ data }: { data: MindMapNodeData }) {
  const structureMode = useContext(structureModeContext);
  const [name, setName] = useState(data.entity.name);
  useEffect(() => setName(data.entity.name), [data.entity.name]);
  return <div className="mindmap-node" tabIndex={0} onDoubleClick={() => data.onEditing(data.entity.id)} onKeyDown={event => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'Escape' && structureMode.active) { event.preventDefault(); structureMode.setActive(false); return; }
    if (shouldCreateStructureNodeOnTab(event.nativeEvent, structureMode.active, markdownSettings.getState().value.tabMovesFocus)) { event.preventDefault(); data.onCreateSibling(data.entity); }
    if (event.key === 'Enter' && !data.editing) { event.preventDefault(); data.onCreateChild(data.entity); }
  }}>
    {data.editing ? <input autoFocus aria-label="编辑实体名称" value={name} onChange={event => setName(event.target.value)} onBlur={() => { if (name.trim() !== data.entity.name) data.onRename(data.entity, name); data.onEditing(null); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } if (event.key === 'Escape') { setName(data.entity.name); data.onEditing(null); } }}/>
      : <button type="button" className="mindmap-label" onClick={() => data.onChoose(data.entity)}>{data.entity.name}<small>{data.entity.kind}</small></button>}
    <button type="button" className="mindmap-add" aria-label={`为${data.entity.name}创建子节点`} onClick={() => data.onCreateChild(data.entity)}><Plus size={13}/></button>
    <button type="button" className="mindmap-delete" aria-label={`删除${data.entity.name}`} onClick={() => data.onDelete(data.entity)}><Trash2 size={13}/></button>
  </div>;
}

function MindMapView({ repository, store, projectId, onEntitySelect }: Omit<KnowledgeViewsProps, 'view' | 'onRelationSelect'>) {
  const state = useStore(store);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<MindMapNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [layoutPreview, setLayoutPreview] = useState<LayoutPreview | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const { undoEntries, redoEntries, refresh: refreshHistory, apply: applyHistory } = useExplorerHistory(repository, projectId, 'mindmap', projectId ?? null);
  const [taskProgress, setTaskProgress] = useState<number | null>(null);
  const layoutTask = useRef<ReturnType<typeof runLayoutTask> | null>(null);
  useEffect(() => () => layoutTask.current?.cancel(), []);
  const [smallScreen, setSmallScreen] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches);
  const dragOrigin = useRef<MindmapNodeLayout[] | null>(null);
  const nodesRef = useRef<Node<MindMapNodeData>[]>(nodes);
  const draftLayouts = useRef<MindmapNodeLayoutInput[] | null>(null);
  const draftMode = useRef<'manual' | 'auto'>('manual');
  const draftCommand = useRef<{ before: MindmapNodeLayout[]; after: MindmapNodeLayout[] } | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftGeneration = useRef(0);
  const draftSaving = useRef(false);
  const draftQueued = useRef(false);
  const relations = useMemo(() => state.neighborhood?.relations ?? [], [state.neighborhood?.relations]);
  const entities = useMemo(() => state.neighborhood?.entities ?? [], [state.neighborhood?.entities]);
  nodesRef.current = nodes;
  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)');
    const update = () => setSmallScreen(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const root = entities.find(entity => entity.id === state.focusEntityId) ?? entities[0];
  const treeRelations = useMemo(() => {
    return root ? projectMindmapTreeRelations(root.id, entities, relations) : [];
  }, [root, entities, relations]);

  const persistMindmapDraft = useCallback(async (): Promise<boolean> => {
    const layouts = draftLayouts.current;
    if (!layouts?.length) return true;
    if (draftSaving.current) { draftQueued.current = true; return false; }
    const submitted = layouts.map(layout => ({ ...layout }));
    const generation = draftGeneration.current;
    const command = draftCommand.current;
    const mode = draftMode.current;
    draftCommand.current = null;
    draftSaving.current = true;
    try {
      const saved = await repository.saveMindmapLayouts(projectId ?? null, submitted, mode);
      const byId = new Map(saved.map(layout => [layout.entityId, layout]));
      const revisionedNodes = nodesRef.current.map(node => {
        const layout = byId.get(node.id);
        return layout ? { ...node, position: { x: layout.x, y: layout.y }, data: { ...node.data, layoutState: layout.layoutState, revision: layout.revision } } : node;
      });
      nodesRef.current = revisionedNodes;
      setNodes(revisionedNodes);
    if (command) await refreshHistory();
      const newer = draftGeneration.current !== generation;
      const remaining = newer ? (draftLayouts.current ?? []).flatMap(layout => {
        const persisted = byId.get(layout.entityId);
        const submittedLayout = submitted.find(item => item.entityId === layout.entityId);
        const unchanged = submittedLayout && layout.x === submittedLayout.x && layout.y === submittedLayout.y && layout.layoutState === submittedLayout.layoutState;
        return unchanged ? [] : [{ ...layout, revision: persisted?.revision ?? layout.revision }];
      }) : [];
      draftLayouts.current = remaining.length ? remaining : null;
      if (!remaining.length) setLayoutDirty(false);
      else setLayoutDirty(true);
      setLayoutError(null);
      if (remaining.length) {
        if (draftTimer.current) clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => { draftTimer.current = null; void persistMindmapDraft(); }, 400);
      }
      return remaining.length === 0;
    } catch (cause) {
      const newerCommand = draftCommand.current as { before: MindmapNodeLayout[]; after: MindmapNodeLayout[] } | null;
      if (draftGeneration.current !== generation && command && newerCommand) draftCommand.current = { before: command.before, after: newerCommand.after };
      setLayoutDirty(true);
      setLayoutError(cause instanceof Error ? cause.message : '布局保存失败；本地草稿仍可重试。');
      return false;
    } finally {
      draftSaving.current = false;
      if (draftQueued.current) {
        draftQueued.current = false;
        if (draftTimer.current) clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => { draftTimer.current = null; void persistMindmapDraft(); }, 0);
      }
    }
  }, [repository, projectId, setNodes, refreshHistory]);

  function scheduleMindmapSave() {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => { draftTimer.current = null; void persistMindmapDraft(); }, 400);
  }
  const queueMindmapDraft = (layouts: MindmapNodeLayoutInput[], mode: 'manual' | 'auto', command: { before: MindmapNodeLayout[]; after: MindmapNodeLayout[] }) => {
    const merged = new Map((draftLayouts.current ?? []).map(layout => [layout.entityId, layout]));
    layouts.forEach(layout => merged.set(layout.entityId, layout));
    draftLayouts.current = [...merged.values()];
    draftMode.current = mode;
    draftGeneration.current += 1;
    draftCommand.current = draftCommand.current ? { before: draftCommand.current.before, after: command.after } : command;
    setLayoutDirty(true);
    scheduleMindmapSave();
  };

  useEffect(() => {
    const unregister = store.getState().registerFlush(`mindmap:${projectId ?? 'unassigned'}`, async () => {
      if (draftTimer.current) { clearTimeout(draftTimer.current); draftTimer.current = null; }
      while (draftLayouts.current?.length || draftSaving.current) {
        if (draftSaving.current) await new Promise<void>(resolve => setTimeout(resolve, 20));
        else if (!await persistMindmapDraft()) throw new Error('思维导图布局保存失败，请重试后再关闭窗口。');
      }
    });
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
      if (draftLayouts.current) void persistMindmapDraft().finally(unregister);
      else unregister();
    };
  }, [projectId, store, persistMindmapDraft]);
  const createNode = useCallback(async (parent: ExplorerEntity) => {
    const result = await repository.createMindmapNode(projectId ?? null, parent.id, '新实体');
    await refreshHistory();
    await store.getState().focus(parent.id, 2);
    onEntitySelect(result.entity);
    setEditingId(result.entity.id);
  }, [repository, projectId, store, onEntitySelect, refreshHistory]);
  const rename = useCallback(async (entity: ExplorerEntity, name: string) => {
    await repository.renameEntity(projectId ?? null, entity.id, name, entity.revision);
    await refreshHistory();
    await store.getState().focus(state.focusEntityId, 2);
  }, [repository, projectId, store, state.focusEntityId, refreshHistory]);
  const remove = useCallback(async (entity: ExplorerEntity) => {
    await repository.deleteEntity(projectId ?? null, entity.id, entity.revision);
    await refreshHistory();
    await store.getState().focus(state.focusEntityId === entity.id ? null : state.focusEntityId, 2);
  }, [repository, projectId, store, state.focusEntityId, refreshHistory]);

  useEffect(() => {
    if (!root) { setNodes([]); setEdges([]); return; }
    const children = new Map<string, string[]>();
    treeRelations.forEach(relation => children.set(relation.sourceEntityId, [...(children.get(relation.sourceEntityId) ?? []), relation.targetEntityId]));
    const visited = new Set<string>();
    const positions = new Map<string, { x: number; y: number }>();
    let nextRow = 0;
    const walk = (id: string, depth: number): number => {
      if (visited.has(id)) return positions.has(id) ? positions.get(id)!.y / 120 : nextRow++;
      visited.add(id);
      const childRows = (children.get(id) ?? []).map(child => walk(child, depth + 1));
      const row = childRows.length ? (childRows[0]! + childRows[childRows.length - 1]!) / 2 : nextRow++;
      positions.set(id, { x: depth * 250, y: row * 120 });
      return row;
    };
    walk(root.id, 0);
    const visible = entities.filter(entity => positions.has(entity.id));
    let alive = true;
    void repository.listMindmapLayouts(projectId ?? null, visible.map(entity => entity.id)).then(layouts => {
      if (!alive) return;
      const layoutById = new Map(layouts.map(layout => [layout.entityId, layout]));
      setNodes(visible.map(entity => {
        const saved = layoutById.get(entity.id);
        const draft = draftLayouts.current?.find(layout => layout.entityId === entity.id);
        const current = nodesRef.current.find(node => node.id === entity.id);
        return { id: entity.id, type: 'mindmap', position: saved ? { x: saved.x, y: saved.y } : positions.get(entity.id)!, data: {
          entity,
          onChoose: onEntitySelect,
          onCreateChild: parent => void createNode(parent),
          onCreateSibling: sibling => void repository.createMindmapSibling(projectId ?? null, sibling.id, '新实体').then(result => { void store.getState().focus(result.relation ? root.id : result.entity.id, 2); onEntitySelect(result.entity); setEditingId(result.entity.id); }),
          onRename: (item, name) => void rename(item, name),
          onDelete: item => void remove(item),
          editing: editingId === entity.id,
          onEditing: setEditingId,
          layoutState: draft?.layoutState ?? current?.data.layoutState ?? saved?.layoutState ?? 'auto',
          revision: saved?.revision ?? current?.data.revision ?? 1,
        } };
      }));
      if (!draftLayouts.current?.length) setLayoutDirty(false);
    }).catch(cause => setLayoutError(cause instanceof Error ? cause.message : '无法读取思维导图布局。'));
    setEdges(treeRelations.filter(relation => visible.some(entity => entity.id === relation.sourceEntityId) && visible.some(entity => entity.id === relation.targetEntityId)).map(relation => ({ id: relation.id, source: relation.sourceEntityId, target: relation.targetEntityId, label: relation.kind, type: 'smoothstep', animated: false })));
    return () => { alive = false; };
  }, [root, entities, relations, treeRelations, editingId, onEntitySelect, createNode, rename, remove, repository, projectId, store, setNodes, setEdges]);

  const previewAutomaticLayout = async () => {
    layoutTask.current?.cancel();
    layoutTask.current = null;
    setLayoutPreview(null);
    setTaskProgress(0);
    let task: ReturnType<typeof runLayoutTask> | null = null;
    try {
      task = runLayoutTask({ algorithm: 'mindmap-tree', nodes: nodes.map(node => ({ id: node.id, x: node.position.x, y: node.position.y, width: 180, height: 80, movable: node.data.layoutState === 'auto' })), edges: edges.map(edge => ({ source: edge.source, target: edge.target })) }, setTaskProgress);
      layoutTask.current = task;
      setLayoutPreview(await task.promise);
    }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setLayoutError(cause instanceof Error ? cause.message : '布局计算失败。'); }
    finally { if (layoutTask.current === task) { layoutTask.current = null; setTaskProgress(null); } }
  };
  const applyAutomaticLayout = async () => {
    if (!layoutPreview) return;
    if (draftTimer.current) { clearTimeout(draftTimer.current); draftTimer.current = null; }
    if (draftLayouts.current?.length && !await persistMindmapDraft()) return;
    const movableIds = new Set(nodesRef.current.filter(node => node.data.layoutState === 'auto').map(node => node.id));
    const applicableMoves = layoutPreview.movedNodes.filter(item => movableIds.has(item.nodeId));
    const moved = new Map(applicableMoves.map(item => [item.nodeId, item.to]));
    const before = nodesRef.current.map(node => ({ entityId: node.id, x: node.position.x, y: node.position.y, layoutState: node.data.layoutState, revision: node.data.revision }));
    const next = nodesRef.current.map(node => moved.has(node.id) ? { ...node, position: moved.get(node.id)! } : node);
    nodesRef.current = next;
    setNodes(next);
    setLayoutDirty(true);
    const movedIds = new Set(applicableMoves.map(item => item.nodeId));
    const layouts = next.filter(node => movedIds.has(node.id)).map(node => ({ entityId: node.id, x: node.position.x, y: node.position.y, layoutState: 'auto' as const, revision: node.data.revision }));
    queueMindmapDraft(layouts, 'auto', { before, after: next.map(node => ({ entityId: node.id, x: node.position.x, y: node.position.y, layoutState: node.data.layoutState, revision: node.data.revision })) });
    if (await persistMindmapDraft()) setLayoutPreview(null);
  };

  const onNodeDragStart = () => {
    dragOrigin.current = nodes.map(node => ({ entityId: node.id, x: node.position.x, y: node.position.y, layoutState: node.data.layoutState, revision: node.data.revision }));
  };
  const onNodeDragStop = (_event: MouseEvent | TouchEvent, dragged: Node<MindMapNodeData>) => {
    const before = dragOrigin.current ?? nodesRef.current.map(node => ({ entityId: node.id, x: node.position.x, y: node.position.y, layoutState: node.data.layoutState, revision: node.data.revision }));
    dragOrigin.current = null;
    const current = nodesRef.current.find(node => node.id === dragged.id);
    if (!current) return;
    const next = nodesRef.current.map(node => node.id === dragged.id ? { ...node, position: dragged.position, data: { ...node.data, layoutState: 'manual' as const } } : node);
    nodesRef.current = next;
    setNodes(next);
    setLayoutDirty(true);
    queueMindmapDraft([{ entityId: dragged.id, x: dragged.position.x, y: dragged.position.y, layoutState: 'manual', revision: current.data.revision }], 'manual', { before, after: next.map(node => ({ entityId: node.id, x: node.position.x, y: node.position.y, layoutState: node.data.layoutState, revision: node.data.revision })) });
  };

  const createTreeRelation = async (connection: { source?: string | null; target?: string | null }) => {
    if (!connection.source || !connection.target) return;
    try {
      await repository.createRelation({ projectId: projectId ?? null, sourceEntityId: connection.source, targetEntityId: connection.target, kind: '层级', hierarchy: true, confirmation: 'confirmed' }, crypto.randomUUID(), 'mindmap');
      await refreshHistory();
      await store.getState().focus(root?.id ?? connection.source, 2);
    } catch (cause) { setLayoutError(cause instanceof Error ? cause.message : '无法创建层级关系。'); }
  };

  const undoMindmap = async () => {
    if (!undoEntries.length) return;
    try { await applyHistory('undo'); await store.getState().focus(state.focusEntityId, 2); }
    catch (cause) { setLayoutError(cause instanceof Error ? cause.message : '撤销布局失败。'); }
  };
  const redoMindmap = async () => {
    if (!redoEntries.length) return;
    try { await applyHistory('redo'); await store.getState().focus(state.focusEntityId, 2); }
    catch (cause) { setLayoutError(cause instanceof Error ? cause.message : '重做布局失败。'); }
  };

  const [structureMode, setStructureMode] = useState(false);
  const structureModeValue = useMemo(() => ({ active: structureMode, setActive: setStructureMode }), [structureMode]);
  const nodeTypes = useMemo(() => ({ mindmap: MindMapNode }), []);
  const treeRelationIds = new Set(treeRelations.map(relation => relation.id));
  const nonTree = relations.filter(relation => !treeRelationIds.has(relation.id));
  return <section className="explorer-view mindmap-view" aria-label="思维导图视图">
    <header className="explorer-toolbar"><strong><GitBranch size={15}/>层级视图</strong><span>{entities.length} 个实体 · {nonTree.length} 条非树关系已折叠</span>{layoutDirty && <span className="canvas-save-state">未保存</span>}<button type="button" className="icon-button mindmap-auto-layout" title="预览自动布局" aria-label="预览自动布局" onClick={() => void previewAutomaticLayout()}><WandSparkles size={15}/></button>{taskProgress !== null && <><progress className="layout-progress" aria-label="自动布局进度" value={taskProgress} max={1}/><button type="button" className="icon-button" title="取消自动布局" aria-label="取消自动布局" onClick={() => layoutTask.current?.cancel()}><Trash2 size={14}/></button></>}<button type="button" className="icon-button" title="撤销布局" aria-label="撤销布局" disabled={!undoEntries.length} onClick={() => void undoMindmap()}><Undo2 size={15}/></button><button type="button" className="icon-button" title="重做布局" aria-label="重做布局" disabled={!redoEntries.length} onClick={() => void redoMindmap()}><Redo2 size={15}/></button><button type="button" className="icon-button" aria-pressed={structureMode} title="结构编辑模式：Tab 新增同级节点，Esc 退出" onClick={() => setStructureMode(value => !value)}>结构编辑</button><button type="button" className="icon-button" title="新建子节点" aria-label="新建子节点" disabled={!root || projectId === undefined} onClick={() => root && void createNode(root)}><Plus size={16}/></button></header>
    {layoutPreview && <div className="layout-preview"><span>布局预览 · {layoutPreview.algorithm} · 移动 {layoutPreview.movedNodes.length} 个节点 · 冲突 {layoutPreview.conflicts.length}</span><button type="button" className="primary-button" disabled={!layoutPreview.movedNodes.length} onClick={() => void applyAutomaticLayout()}>应用</button><button type="button" onClick={() => setLayoutPreview(null)}>取消</button>{layoutPreview.conflicts.length > 0 && <small>{layoutPreview.conflicts.slice(0, 2).join('；')}</small>}</div>}
    {layoutError && <p className="explorer-error" role="alert">{layoutError}<button type="button" onClick={() => void persistMindmapDraft()}>重试</button></p>}
    <structureModeContext.Provider value={structureModeValue}>
    <div className="mindmap-stage" onDoubleClick={event => { if ((event.target as HTMLElement).closest('.react-flow__pane') && root) void createNode(root); }} onKeyDown={event => {
      if (event.target !== event.currentTarget || !root) return;
      if (event.key === 'Escape' && structureMode) { event.preventDefault(); setStructureMode(false); return; }
      if (event.key === 'Enter') { event.preventDefault(); void createNode(root); }
      if (shouldCreateStructureNodeOnTab(event.nativeEvent, structureMode, markdownSettings.getState().value.tabMovesFocus)) { event.preventDefault(); void createNode(root); }
    }} tabIndex={0} aria-label="思维导图画布">
      {root ? <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} nodesDraggable={!smallScreen} selectionOnDrag={!smallScreen} onNodesChange={onNodesChange} onEdgesChange={changes => { onEdgesChange(changes); for (const change of changes) if (change.type === 'remove') { const relation = relations.find(item => item.id === change.id); if (relation) void repository.deleteRelation(projectId ?? null, relation.id, relation.revision, crypto.randomUUID(), 'mindmap').then(async () => { await refreshHistory(); await store.getState().focus(root.id, 2); }).catch(cause => setLayoutError(cause instanceof Error ? cause.message : '无法删除层级关系。')); } }} onNodeDragStart={onNodeDragStart} onNodeDragStop={onNodeDragStop} onConnect={connection => void createTreeRelation(connection)} fitView proOptions={{ hideAttribution: true }}><Background color="var(--border)" gap={24}/><Controls/></ReactFlow>
        : <div className="graph-empty"><h2>还没有可用于思维导图的实体</h2><p>先从素材审核确认实体，或创建项目实体。</p><button className="primary-button" type="button" disabled={projectId === undefined} onClick={() => void repository.createEntity({ projectId: projectId ?? null, name: '新实体', kind: '概念' }).then(entity => store.getState().focus(entity.id, 1))}><Plus size={15}/>创建根实体</button></div>}
      {nonTree.length > 0 && <div className="non-tree-relations" aria-label="折叠的非树关系"><strong>非树关系</strong>{nonTree.slice(0, 5).map(relation => <button key={relation.id} type="button" onClick={() => { const target = entities.find(entity => entity.id === relation.sourceEntityId); if (target) onEntitySelect(target); }}>{relation.kind} · {relation.sourceEntityId.slice(0, 6)} → {relation.targetEntityId.slice(0, 6)}</button>)}</div>}
      {state.loading && <span className="view-loading"><LoaderCircle size={15}/>正在加载</span>}
    </div>
    </structureModeContext.Provider>
  </section>;
}

export function KnowledgeViews(props: KnowledgeViewsProps) {
  if (props.view === 'graph') return <GraphView {...props}/>;
  if (props.view === 'mindmap') return <MindMapView {...props}/>;
  if (props.view === 'timeline') return <TimelineView projectId={props.projectId} repository={props.repository} onEntitySelect={props.onEntitySelect} {...(props.onOpenNote ? { onOpenNote: props.onOpenNote } : {})} {...(props.onSelectAsset ? { onSelectAsset: props.onSelectAsset } : {})} {...(props.onEventSelect ? { onEventSelect: props.onEventSelect } : {})}/>;
  if (props.view === 'canvas') return <CanvasView projectId={props.projectId} repository={props.repository} store={props.store} onEntitySelect={props.onEntitySelect} onRelationSelect={props.onRelationSelect} {...(props.onOpenNote ? { onOpenNote: props.onOpenNote } : {})} {...(props.onSelectAsset ? { onSelectAsset: props.onSelectAsset } : {})} {...(props.onEventSelect ? { onEventSelect: props.onEventSelect } : {})} {...(props.onCreateNote ? { onCreateNote: props.onCreateNote } : {})}/>;
  return <div className="view-empty"><div className="empty-icon"><Plus size={20}/></div><h2>请选择一个视图</h2></div>;
}
