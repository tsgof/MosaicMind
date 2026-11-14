import { VectorBox } from '../ui/VectorBox';
import { VectorField } from '../ui/VectorField';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import '@xyflow/react/dist/style.css';
import Graph from 'graphology';
import { Circle,Focus,Group,LoaderCircle,Maximize2,Plus,Redo2,RotateCcw,Search,Trash2,Undo2,ZoomIn,ZoomOut } from 'lucide-react';
import { useCallback,useEffect,useMemo,useRef,useState } from 'react';
import type { SvgGraphRenderer } from './SvgGraphRenderer';
import { GraphBackground } from './GraphBackground';
import { rememberGraphFocus, type GraphFocus } from './svgGraphFocus';
import { useStore } from 'zustand';
import type { ExplorerEntity } from '../domain/explorer';
import { useExplorerHistory } from '../state/useExplorerHistory';
import { type KnowledgeViewsProps } from './KnowledgeViewTypes';
export function GraphView({ repository, store, projectId, onEntitySelect, onRelationSelect }: Omit<KnowledgeViewsProps, 'view'>) {
  const state = useStore(store);
  const container = useRef<HTMLDivElement>(null);
  const sigma = useRef<SvgGraphRenderer | null>(null);
  const graphFocus = useRef<GraphFocus>(null);
  const [engine, setEngine] = useState<'svg' | 'list'>('svg');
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
    let renderer: SvgGraphRenderer | null = null;
    graphRef.current = graph;
    sigma.current?.kill();
    void import('./SvgGraphRenderer').then(({ SvgGraphRenderer }) => {
      if (cancelled) return;
      try {
        renderer = new SvgGraphRenderer(graph, root, { restoreFocus: graphFocus.current, nodeReducer: (key, data) => {
          if (selectedGraphIdsRef.current.includes(key)) return { ...data, color: '#f0b35b', size: Math.max(data.size, 10) };
          if (!clusteredRef.current) return {};
          const kind = graph.getNodeAttribute(key, 'entityKind') as string;
          const colors: Record<string, string> = { 人物: '#5bc0a5', 地点: '#78a6db', 组织: '#d17ad8', 概念: '#e5a84b', 物品: '#e47b69' };
          return { ...data, color: colors[kind] ?? '#a6b2b8' };
        }, onNode: (node) => {
          const entity = nodeMap.get(node);
          if (entity) { onEntitySelect(entity); void store.getState().focus(entity.id, 1); }
        }, onEdge: (edge) => {
          const id = graph.getEdgeAttribute(edge, 'relationId') as string | undefined;
          const relation = relations.find(item => item.id === id);
          if (relation) { setSelectedRelationId(relation.id); onRelationSelect(relation); }
        } });
        sigma.current = renderer;
        setEngine('svg');
      } catch { setEngine('list'); }
    }).catch(() => { if (!cancelled) setEngine('list'); });
    return () => { graphFocus.current = rememberGraphFocus(root, graphFocus.current); cancelled = true; renderer?.kill(); if (sigma.current === renderer) sigma.current = null; };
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
    <VectorBox as="header" className="explorer-toolbar">
      <VectorBox as="label" className="explorer-search"><Search size={15}/><span className="sr-only">搜索实体</span><VectorField value={search} onChange={event => void runSearch(event.target.value)} placeholder="搜索实体"/></VectorBox>
      <VectorSelect aria-label="实体类型筛选" value={entityKind} onChange={event => setEntityKind(event.target.value)}><option value="">所有实体类型</option>{[...new Set(entities.map(item => item.kind))].map(kind => <option key={kind}>{kind}</option>)}</VectorSelect>
      <VectorSelect aria-label="关系类型筛选" value={relationKind} onChange={event => setRelationKind(event.target.value)}><option value="">所有关系类型</option>{[...new Set(relations.map(item => item.kind))].map(kind => <option key={kind}>{kind}</option>)}</VectorSelect>
      <VectorSelect aria-label="最低置信度" value={minConfidence} onChange={event => setMinConfidence(event.target.value)}><option value="">任意置信度</option><option value="0.5">50% 以上</option><option value="0.8">80% 以上</option><option value="0.95">95% 以上</option></VectorSelect>
      <VectorSelect aria-label="关系确认状态" value={confirmation} onChange={event => setConfirmation(event.target.value)}><option value="">全部状态</option><option value="confirmed,edited">已确认</option><option value="pending">待确认</option><option value="rejected">已拒绝</option></VectorSelect>
      <VectorSelect aria-label="证据来源类型" value={sourceType} onChange={event => setSourceType(event.target.value)}><option value="">所有来源</option><option value="note">笔记</option><option value="asset">素材</option></VectorSelect>
      <VectorButton type="button" className="icon-button" title="应用筛选" aria-label="应用筛选" onClick={applyFilters}><Focus size={16}/></VectorButton>
      <VectorCopy as="span" className="explorer-count">{entities.length} 个实体 · {relations.length} 条关系</VectorCopy>
      <VectorButton type="button" className="icon-button" title="放大图谱" aria-label="放大图谱" onClick={() => void sigma.current?.getCamera().zoomIn({ duration: 180 })}><ZoomIn size={16}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="缩小图谱" aria-label="缩小图谱" onClick={() => void sigma.current?.getCamera().zoomOut({ duration: 180 })}><ZoomOut size={16}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="适应画布" aria-label="适应画布" onClick={() => void sigma.current?.getCamera().reset({ duration: 180 })}><Maximize2 size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title={selectionMode ? '退出框选' : '开始框选'} aria-label={selectionMode ? '退出框选' : '开始框选'} aria-pressed={selectionMode} onClick={() => setSelectionMode(value => !value)}><span aria-hidden="true">▧</span></VectorButton>
      <VectorButton type="button" className="icon-button" title="按实体类型聚类" aria-label="按实体类型聚类" aria-pressed={clustered} onClick={() => setClustered(value => !value)}><Group size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="创建所选实体间的关系" aria-label="创建关系" disabled={selectedGraphIds.length !== 2} onClick={() => void createRelation()}><Plus size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="删除所选关系" aria-label="删除关系" disabled={!selectedRelationId} onClick={() => void deleteSelectedRelation()}><Trash2 size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="撤销知识操作" aria-label="撤销知识操作" disabled={!graphHistory.undoEntries.length} onClick={() => void graphHistory.apply('undo').then(() => reload(state.focusEntityId))}><Undo2 size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="重做知识操作" aria-label="重做知识操作" disabled={!graphHistory.redoEntries.length} onClick={() => void graphHistory.apply('redo').then(() => reload(state.focusEntityId))}><Redo2 size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="加载第二层邻域" aria-label="加载第二层邻域" onClick={() => void reload(state.focusEntityId, 2)}><Focus size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" title="重置焦点" aria-label="重置焦点" onClick={() => void reload(state.focusEntityId, 1)}><RotateCcw size={15}/></VectorButton>
    </VectorBox>
    {state.error && <VectorBox copy as="p" className="explorer-error" role="alert">{state.error}</VectorBox>}
    <VectorCopy as="div" className="graph-stage">
      <GraphBackground/>
      <div ref={container} className="sigma-stage" aria-label="SVG 知识图谱" data-renderer={engine} onPointerDownCapture={event => { if (!selectionMode || event.button !== 0) return; event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); const rect = event.currentTarget.getBoundingClientRect(); dragStart.current = { x: (event.clientX - rect.left) * event.currentTarget.clientWidth / rect.width, y: (event.clientY - rect.top) * event.currentTarget.clientHeight / rect.height }; setBox({ x: dragStart.current.x, y: dragStart.current.y, width: 0, height: 0 }); }} onPointerMove={event => { if (!selectionMode || !dragStart.current) return; const rect = event.currentTarget.getBoundingClientRect(); const point = { x: (event.clientX - rect.left) * event.currentTarget.clientWidth / rect.width, y: (event.clientY - rect.top) * event.currentTarget.clientHeight / rect.height }; setBox({ x: Math.min(dragStart.current.x, point.x), y: Math.min(dragStart.current.y, point.y), width: Math.abs(point.x - dragStart.current.x), height: Math.abs(point.y - dragStart.current.y) }); }} onPointerUpCapture={event => { if (!selectionMode || !dragStart.current) return; event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); const point = { x: (event.clientX - rect.left) * event.currentTarget.clientWidth / rect.width, y: (event.clientY - rect.top) * event.currentTarget.clientHeight / rect.height }; selectBox(point); dragStart.current = null; setBox(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={event => { dragStart.current = null; setBox(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} />
      {box && <svg className="graph-selection-paint" aria-hidden="true"><rect x={box.x} y={box.y} width={box.width} height={box.height}/></svg>}
      {engine === 'list' && <VectorCopy as="div" className="graph-accessible-list" aria-label="图谱节点列表">{entities.map(entity => <VectorButton key={entity.id} type="button" onClick={() => { onEntitySelect(entity); void store.getState().focus(entity.id, 1); }}>{entity.name} · {entity.kind}</VectorButton>)}</VectorCopy>}
      {!entities.length && !state.loading && <div className="graph-empty"><Circle size={18}/><VectorCopy as="h2">知识图谱等待关系</VectorCopy><VectorCopy as="p">当前项目还没有已确认的关系。</VectorCopy><VectorButton type="button" className="primary-button" disabled={projectId === undefined} onClick={() => void repository.createEntity({ projectId: projectId ?? null, name: '新实体', kind: '概念' }).then(entity => { onEntitySelect(entity); return store.getState().focus(entity.id, 1); })}><Plus size={15}/>创建根实体</VectorButton></div>}
      {state.loading && <VectorBox copy as="span" className="view-loading"><LoaderCircle size={15}/>正在加载邻域</VectorBox>}
      {state.neighborhood?.nextCursor && <VectorButton className="load-more" type="button" onClick={() => void store.getState().loadMore()}>继续加载邻近实体</VectorButton>}
      {state.neighborhood?.nextRelationCursor && <VectorButton className="load-more load-more-relations" type="button" onClick={() => void store.getState().loadMoreRelations()}>继续加载邻近关系</VectorButton>}
    </VectorCopy>
  </section>;
}
