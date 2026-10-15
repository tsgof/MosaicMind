import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Background, Controls, ReactFlow, type Connection, type Edge, type Node, type ReactFlowInstance, useEdgesState, useNodesState } from '@xyflow/react';
import { ChevronsDownUp, Group, LoaderCircle, Plus, Redo2, RefreshCw, Undo2, WandSparkles, X } from 'lucide-react';
import type { CanvasSource, CanvasViewport, ExplorerCanvas, ExplorerCanvasNode, ExplorerEntity, ExplorerRelation, ExplorerSource, ExplorerTimelineEvent, LayoutPreview, NodeLayoutInput } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import type { ViewWorkspaceStore } from '../state/viewWorkspace';
import { useExplorerHistory } from '../state/useExplorerHistory';
import { runLayoutTask } from '../domain/layoutTask';

interface CanvasViewProps {
  projectId: string | null | undefined;
  repository: ExplorerRepository;
  store: ViewWorkspaceStore;
  onEntitySelect(entity: ExplorerEntity): void;
  onRelationSelect?(relation: ExplorerRelation): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
  onCreateNote?(): Promise<{ id: string } | null>;
}

interface CanvasNodeData extends Record<string, unknown> {
  source: CanvasSource;
  title: string;
  subtitle: string;
  label: string;
  revision: number;
  layoutState: 'auto' | 'manual' | 'locked';
  width: number;
  height: number;
  collapsed: boolean;
  color: string | null;
  groupId: string | null;
  zIndex: number;
}
type CanvasFlowNode = Node<CanvasNodeData>;
const initialViewport: CanvasViewport = { x: 0, y: 0, zoom: 1 };

function asFlowNode(node: ExplorerCanvasNode, source: ExplorerSource | undefined): CanvasFlowNode {
  return {
    id: node.id,
    type: 'default',
    position: { x: node.x, y: node.y },
    width: node.width,
    height: node.height,
    selected: false,
    style: { width: node.width, minHeight: node.height, background: node.color ?? 'var(--panel)', borderColor: 'var(--border)', color: 'var(--text)', zIndex: node.zIndex },
    data: { source: node.source, title: source?.title ?? '来源已删除', subtitle: source?.subtitle ?? node.source.sourceType, label: `${source?.title ?? '来源已删除'} · ${source?.subtitle ?? node.source.sourceType}`, revision: node.revision, layoutState: node.layoutState, width: node.width, height: node.height, collapsed: node.collapsed, color: node.color, groupId: node.groupId, zIndex: node.zIndex },
  };
}

export function CanvasView({ projectId, repository, store, onEntitySelect, onRelationSelect, onOpenNote, onSelectAsset, onEventSelect, onCreateNote }: CanvasViewProps) {
  const [canvases, setCanvases] = useState<ExplorerCanvas[]>([]);
  const [canvas, setCanvas] = useState<ExplorerCanvas | null>(null);
  const [sources, setSources] = useState<ExplorerSource[]>([]);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedSource, setSelectedSource] = useState('');
  const [createKind, setCreateKind] = useState<'entity' | 'note'>('entity');
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<LayoutPreview | null>(null);
  const { undoEntries, redoEntries, refresh: refreshHistory, apply: applyHistory } = useExplorerHistory(repository, projectId, 'canvas', canvas?.id ?? null);
  const [taskProgress, setTaskProgress] = useState<number | null>(null);
  const layoutTask = useRef<ReturnType<typeof runLayoutTask> | null>(null);
  useEffect(() => () => layoutTask.current?.cancel(), []);
  const [loading, setLoading] = useState(false);
  const [smallScreen, setSmallScreen] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches);
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([]);
  const flow = useRef<ReactFlowInstance<CanvasFlowNode, Edge> | null>(null);
  const canvasRef = useRef<ExplorerCanvas | null>(canvas);
  const nodesRef = useRef<CanvasFlowNode[]>(nodes);
  const viewportRef = useRef<CanvasViewport>(initialViewport);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const queued = useRef(false);
  const dirtyRef = useRef(false);
  const flushFailureRef = useRef(false);
  const pendingNodeIds = useRef(new Set<string>());
  const pendingMode = useRef<'manual' | 'auto'>('manual');
  const saveGeneration = useRef(0);
  const savePendingRef = useRef<() => Promise<boolean>>(async () => true);
  nodesRef.current = nodes;
  canvasRef.current = canvas;

  const sourceMap = useMemo(() => new Map(sources.map(source => [`${source.sourceType}:${source.sourceId}`, source])), [sources]);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)');
    const update = () => setSmallScreen(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const reloadSources = useCallback(async () => {
    if (projectId === undefined) return;
    setSources((await repository.listCanvasSources(projectId, 500)).filter(source => source.sourceType !== 'evidence'));
  }, [projectId, repository]);

  const loadCanvas = useCallback(async (target: ExplorerCanvas) => {
    setLoading(true);
    setError(null);
    try {
      const [savedNodes, savedEdges] = await Promise.all([repository.listCanvasNodes(target.id), repository.listCanvasEdges(target.id)]);
      const sourceRows = await repository.listCanvasSources(projectId ?? null, 500);
      setSources(sourceRows.filter(source => source.sourceType !== 'evidence'));
      const bySource = new Map(sourceRows.map(source => [`${source.sourceType}:${source.sourceId}`, source]));
      const flowNodes = savedNodes.map(node => asFlowNode(node, bySource.get(`${node.source.sourceType}:${node.source.sourceId}`)));
      setNodes(flowNodes);
      nodesRef.current = flowNodes;
      setEdges(savedEdges.map(edge => ({ id: edge.id, source: edge.sourceNodeId, target: edge.targetNodeId, label: edge.label ?? undefined, animated: false, style: { stroke: 'var(--accent)' }, data: { relationId: edge.relationId } })));
      setCanvas(target);
      canvasRef.current = target;
      viewportRef.current = target.viewport;
      setDirty(false);
      await refreshHistory();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '无法读取画布。'); }
    finally { setLoading(false); }
  }, [projectId, repository, setEdges, setNodes, refreshHistory]);

  useEffect(() => {
    if (projectId === undefined) return;
    let active = true;
    let createTimer: number | undefined;
    setCanvas(null);
    setNodes([]);
    setEdges([]);
    setLoading(true);
    const initialize = async () => {
      try {
        const [rows, sourceRows] = await Promise.all([repository.listCanvases(projectId), repository.listCanvasSources(projectId, 500)]);
        if (!active) return;
        setCanvases(rows);
        setSources(sourceRows.filter(source => source.sourceType !== 'evidence'));
        if (rows.length) {
          await loadCanvas(rows[0]!);
        } else {
          // Do not start a SQLite write during a rapid view switch. WebView2
          // can keep the next input event pending while the initial IPC is in
          // flight; a short idle delay preserves automatic first-use setup
          // without blocking navigation away from the empty canvas.
          createTimer = window.setTimeout(() => {
            if (!active) return;
            void repository.createCanvas({ projectId, name: '知识画布' }).then(created => {
              if (!active) return;
              setCanvases([created]);
              return loadCanvas(created);
            }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : '无法创建默认画布。'); });
          }, 1200);
        }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : '无法打开项目画布。'); }
      finally { if (active) setLoading(false); }
    };
    // Give a tab switch a chance to settle before opening the canvas IPC
    // queries. The timer is cancelled when the view is left immediately.
    const loadTimer = window.setTimeout(() => { void initialize(); }, 2000);
    return () => { active = false; if (loadTimer !== undefined) window.clearTimeout(loadTimer); if (createTimer !== undefined) window.clearTimeout(createTimer); if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [projectId, repository, loadCanvas, setNodes, setEdges]);

  const savePending = useCallback(async (): Promise<boolean> => {
    const currentCanvas = canvasRef.current;
    if (!currentCanvas || !dirtyRef.current) return true;
    if (saving.current) { queued.current = true; return false; }
    saving.current = true;
    queued.current = false;
    const dirtyIds = new Set(pendingNodeIds.current);
    const generation = saveGeneration.current;
    const submittedViewport = viewportRef.current;
    const submittedLayouts = new Map(nodesRef.current.filter(node => dirtyIds.has(node.id)).map(node => [node.id, {
      x: node.position.x, y: node.position.y, width: node.data.width, height: node.data.height,
      collapsed: node.data.collapsed, color: node.data.color, groupId: node.data.groupId,
      zIndex: node.data.zIndex, layoutState: node.data.layoutState,
    }]));
    try {
      const layout: NodeLayoutInput[] = nodesRef.current.filter(node => dirtyIds.has(node.id)).map(node => ({ id: node.id, ...submittedLayouts.get(node.id)!, revision: node.data.revision }));
      const mode = pendingMode.current;
      const saved = await repository.saveCanvasLayout(currentCanvas.id, projectId ?? null, currentCanvas.revision, submittedViewport, layout, mode);
      const refreshed = await repository.listCanvasNodes(currentCanvas.id);
      const revisions = new Map(refreshed.map(node => [node.id, node.revision]));
      for (const id of dirtyIds) {
        const current = nodesRef.current.find(node => node.id === id);
        const submitted = submittedLayouts.get(id);
        if (current && submitted && current.position.x === submitted.x && current.position.y === submitted.y && current.data.layoutState === submitted.layoutState && current.data.width === submitted.width && current.data.height === submitted.height && current.data.collapsed === submitted.collapsed && current.data.color === submitted.color && current.data.groupId === submitted.groupId && current.data.zIndex === submitted.zIndex) pendingNodeIds.current.delete(id);
      }
      const revisionedNodes = nodesRef.current.map(node => ({ ...node, data: { ...node.data, revision: revisions.get(node.id) ?? node.data.revision } }));
      nodesRef.current = revisionedNodes;
      setNodes(revisionedNodes);
      setCanvas(saved);
      canvasRef.current = saved;
      const viewportStillCurrent = viewportRef.current.x === submittedViewport.x && viewportRef.current.y === submittedViewport.y && viewportRef.current.zoom === submittedViewport.zoom;
      const stillDirty = pendingNodeIds.current.size > 0 || !viewportStillCurrent || saveGeneration.current !== generation;
      setDirty(stillDirty);
      dirtyRef.current = stillDirty;
      if (!stillDirty) pendingMode.current = 'manual';
      flushFailureRef.current = false;
      setError(null);
      await refreshHistory();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '画布布局保存失败。');
      setDirty(true);
      dirtyRef.current = true;
      flushFailureRef.current = true;
      return false;
    } finally {
      saving.current = false;
      if (queued.current) {
        queued.current = false;
        dirtyRef.current = true;
        setDirty(true);
        setTimeout(() => void savePendingRef.current(), 0);
      }
    }
  }, [projectId, repository, setNodes, refreshHistory]);
  savePendingRef.current = savePending;

  useEffect(() => {
    const flush = async () => {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      while (dirtyRef.current || saving.current) {
        if (dirtyRef.current && !saving.current) await savePendingRef.current();
        else await new Promise<void>(resolve => setTimeout(resolve, 20));
        if (flushFailureRef.current) throw new Error('画布布局保存失败，请使用“重试”后再关闭窗口。');
      }
      if (dirtyRef.current) throw new Error('画布布局尚未保存。');
    };
    const unregister = store.getState().registerFlush(`canvas:${projectId ?? 'unassigned'}`, flush);
    return () => {
      if (dirtyRef.current) void flush().finally(unregister);
      else unregister();
    };
  }, [store, projectId]);

  const scheduleSave = useCallback((nextNodes?: CanvasFlowNode[], viewport?: CanvasViewport, changedNodeIds: string[] = []) => {
    if (nextNodes) { nodesRef.current = nextNodes; setNodes(nextNodes); }
    changedNodeIds.forEach(id => pendingNodeIds.current.add(id));
    pendingMode.current = 'manual';
    if (viewport) viewportRef.current = viewport;
    saveGeneration.current += 1;
    dirtyRef.current = true;
    setDirty(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void savePending(), 450);
  }, [savePending, setNodes]);

  const makeSourceNode = async (source: CanvasSource, position: { x: number; y: number }) => {
    if (!canvas) return;
    if (nodesRef.current.some(node => node.data.source.sourceType === source.sourceType && node.data.source.sourceId === source.sourceId)) return;
    const node = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: source.sourceType, source, dataJson: '{}', x: position.x, y: position.y, layoutState: 'auto' }, projectId ?? null);
    const title = sourceMap.get(`${source.sourceType}:${source.sourceId}`);
    const added = asFlowNode(node, title);
    setNodes(current => { const next = [...current, added]; nodesRef.current = next; return next; });
    await refreshHistory();
    setError(null);
  };

  const addSelectedSource = async () => {
    const source = sources.find(item => `${item.sourceType}:${item.sourceId}` === selectedSource);
    if (source && source.sourceType !== 'evidence') await makeSourceNode({ sourceType: source.sourceType, sourceId: source.sourceId }, { x: 40 + nodes.length % 3 * 280, y: 40 + Math.floor(nodes.length / 3) * 150 });
  };

  const onConnect = async (connection: Connection) => {
    if (!canvas || !connection.source || !connection.target) return;
    const source = nodesRef.current.find(node => node.id === connection.source)?.data.source;
    const target = nodesRef.current.find(node => node.id === connection.target)?.data.source;
    let relationId: string | undefined;
    if (source?.sourceType === 'entity' && target?.sourceType === 'entity') {
      const relations = await repository.listEntityRelations(projectId ?? null, source.sourceId);
      relationId = relations.find(relation => relation.targetEntityId === target.sourceId)?.id;
    }
    const edge = await repository.createCanvasEdge({ canvasId: canvas.id, sourceNodeId: connection.source, targetNodeId: connection.target, ...(relationId ? { relationId } : {}) }, projectId ?? null);
    setEdges(current => [...current, { id: edge.id, source: edge.sourceNodeId, target: edge.targetNodeId, label: edge.label ?? undefined, style: { stroke: 'var(--border-strong)' } }]);
    await refreshHistory();
  };

  const onNodeClick = (_event: React.MouseEvent, node: CanvasFlowNode) => {
    setSelectedNodeIds([node.id]);
    const source = node.data.source;
    if (source.sourceType === 'entity') {
      void repository.getEntity(projectId ?? null, source.sourceId).then(onEntitySelect).catch(cause => setError(cause instanceof Error ? cause.message : '实体来源不可用。'));
    } else if (source.sourceType === 'relation') {
      void repository.getRelation(projectId ?? null, source.sourceId).then(relation => onRelationSelect?.(relation)).catch(cause => setError(cause instanceof Error ? cause.message : '关系来源不可用。'));
    } else if (source.sourceType === 'note') onOpenNote?.(source.sourceId);
    else if (source.sourceType === 'asset') onSelectAsset?.(source.sourceId);
    else if (source.sourceType === 'event') {
      void repository.getTimelineEvent(projectId ?? null, source.sourceId).then(event => {
        onEventSelect?.(event);
        const entityLink = event.sourceLinks.find(link => link.sourceType === 'entity');
        if (entityLink) return repository.getEntity(projectId ?? null, entityLink.sourceId).then(onEntitySelect);
        if (event.sourceLinks[0]?.sourceType === 'note') onOpenNote?.(event.sourceLinks[0].sourceId);
        if (event.sourceLinks[0]?.sourceType === 'asset') onSelectAsset?.(event.sourceLinks[0].sourceId);
      }).catch(cause => setError(cause instanceof Error ? cause.message : '事件来源不可用。'));
    }
  };

  const removeSelected = async () => {
    if (!canvas || !selectedNodeIds.length) return;
    const selected = nodesRef.current.filter(node => selectedNodeIds.includes(node.id));
    for (const node of selected) await repository.deleteCanvasNode(canvas.id, projectId ?? null, node.id, node.data.revision);
    await refreshHistory();
    const ids = new Set(selected.map(node => node.id));
    setNodes(current => current.filter(node => !ids.has(node.id)));
    nodesRef.current = nodesRef.current.filter(node => !ids.has(node.id));
    setEdges(current => current.filter(edge => !ids.has(edge.source) && !ids.has(edge.target)));
    setSelectedNodeIds([]);
  };

  const updateSelectedNodes = (update: (node: CanvasFlowNode) => CanvasFlowNode) => {
    const ids = new Set(selectedNodeIds);
    const next = nodesRef.current.map(node => ids.has(node.id) ? update(node) : node);
    scheduleSave(next, undefined, [...ids]);
  };

  const computePreview = async () => {
    layoutTask.current?.cancel();
    layoutTask.current = null;
    setPreview(null);
    setTaskProgress(0);
    setError(null);
    let task: ReturnType<typeof runLayoutTask> | null = null;
    try {
      task = runLayoutTask({ algorithm: 'canvas-grid', edges: edges.map(edge => ({ source: edge.source, target: edge.target })), nodes: nodes.map(node => ({ id: node.id, x: node.position.x, y: node.position.y, width: node.data.width, height: node.data.height, movable: node.data.layoutState === 'auto' })) }, setTaskProgress);
      layoutTask.current = task;
      setPreview(await task.promise);
    }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : '布局计算失败。'); }
    finally { if (layoutTask.current === task) { layoutTask.current = null; setTaskProgress(null); } }
  };

  const applyPreview = async () => {
    if (!canvas || !preview) return;
    if (dirtyRef.current) {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      if (!await savePendingRef.current() || dirtyRef.current) return;
    }
    const movableIds = new Set(nodesRef.current.filter(node => node.data.layoutState === 'auto').map(node => node.id));
    const applicableMoves = preview.movedNodes.filter(item => movableIds.has(item.nodeId));
    const positions = new Map(applicableMoves.map(item => [item.nodeId, item.to]));
    const next = nodesRef.current.map(node => {
      const position = positions.get(node.id);
      return position ? { ...node, position } : node;
    });
    const changedIds = applicableMoves.map(item => item.nodeId);
    pendingMode.current = 'auto';
    setNodes(next);
    nodesRef.current = next;
    changedIds.forEach(id => pendingNodeIds.current.add(id));
    saveGeneration.current += 1;
    setDirty(true);
    dirtyRef.current = true;
    const saved = await savePendingRef.current();
    if (saved && !dirtyRef.current) {
      setPreview(null);
    }
  };

  const undoLayout = async () => {
    if (!canvas || !undoEntries.length) return;
    try {
      await applyHistory('undo');
      await loadCanvas(canvas);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : '撤销布局失败。'); }
  };
  const redoLayout = async () => {
    if (!canvas || !redoEntries.length) return;
    try {
      await applyHistory('redo');
      await loadCanvas(canvas);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : '重做布局失败。'); }
  };

  const removeSelectedEdges = async () => {
    if (!canvas || !selectedEdgeIds.length) return;
    const selected = await repository.listCanvasEdges(canvas.id);
    for (const edge of selected.filter(item => selectedEdgeIds.includes(item.id))) {
      await repository.deleteCanvasEdge(canvas.id, projectId ?? null, edge.id);
    }
    await refreshHistory();
    setEdges(current => current.filter(edge => !selectedEdgeIds.includes(edge.id)));
    setSelectedEdgeIds([]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('input,button,select,textarea,[contenteditable="true"]')) return;
    if (event.key.toLowerCase() === 'f') { event.preventDefault(); void flow.current?.fitView({ padding: 0.18, duration: 160 }); }
    if (event.key === '0') { event.preventDefault(); void flow.current?.setViewport(initialViewport, { duration: 160 }); scheduleSave(undefined, initialViewport); }
    if (event.code === 'Space') event.preventDefault();
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedNodeIds.length) { event.preventDefault(); void removeSelected(); }
  };

  return <section className="explorer-view canvas-view" aria-label="无限画布视图">
    <header className="explorer-toolbar canvas-toolbar">
      <select aria-label="当前画布" value={canvas?.id ?? ''} onChange={event => { const target = canvases.find(item => item.id === event.target.value); if (target) void loadCanvas(target); }}><option value="">选择画布</option>{canvases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <button type="button" className="icon-button" aria-label="新建画布" title="新建画布" onClick={() => void repository.createCanvas({ projectId: projectId ?? null, name: `知识画布 ${canvases.length + 1}` }).then(created => { setCanvases(current => [created, ...current]); return loadCanvas(created); }).catch(cause => setError(cause instanceof Error ? cause.message : '画布创建失败。'))}><Plus size={15}/></button>
      <select aria-label="添加来源" value={selectedSource} onChange={event => setSelectedSource(event.target.value)}><option value="">选择项目来源</option>{sources.map(source => <option key={`${source.sourceType}:${source.sourceId}`} value={`${source.sourceType}:${source.sourceId}`}>{source.title} · {source.subtitle}</option>)}</select>
      <button type="button" className="icon-button" aria-label="添加来源节点" title="添加来源节点" disabled={!selectedSource} onClick={() => void addSelectedSource()}><Plus size={16}/></button>
      <select aria-label="双击空白处创建" value={createKind} onChange={event => setCreateKind(event.target.value as 'entity' | 'note')}><option value="entity">双击创建实体</option><option value="note">双击创建笔记</option></select>
      <button type="button" className="icon-button" aria-label="预览自动布局" title="预览自动布局" onClick={computePreview}><WandSparkles size={16}/></button>
      {taskProgress !== null && <><progress className="layout-progress" aria-label="自动布局进度" value={taskProgress} max={1}/><button type="button" className="icon-button" aria-label="取消自动布局" title="取消自动布局" onClick={() => layoutTask.current?.cancel()}><X size={14}/></button></>}
      <button type="button" className="icon-button" aria-label="撤销布局" title="撤销布局" disabled={!undoEntries.length} onClick={() => void undoLayout()}><Undo2 size={15}/></button>
      <button type="button" className="icon-button" aria-label="重做布局" title="重做布局" disabled={!redoEntries.length} onClick={() => void redoLayout()}><Redo2 size={15}/></button>
      <button type="button" className="icon-button" aria-label="删除选中节点" title="删除选中节点" disabled={!selectedNodeIds.length} onClick={() => void removeSelected()}><X size={15}/></button>
      <button type="button" className="icon-button" aria-label="删除选中连接" title="删除选中连接" disabled={!selectedEdgeIds.length} onClick={() => void removeSelectedEdges()}><X size={15}/></button>
      <button type="button" className="icon-button canvas-batch-action" aria-label="分组所选节点" title="分组所选节点" disabled={selectedNodeIds.length < 2} onClick={() => { const groupId = crypto.randomUUID(); updateSelectedNodes(node => ({ ...node, data: { ...node.data, groupId } })); }}><Group size={15}/></button>
      <label className="canvas-color-control" title="所选节点颜色"><span className="sr-only">所选节点颜色</span><input type="color" aria-label="所选节点颜色" disabled={!selectedNodeIds.length} value={nodes.find(node => selectedNodeIds.includes(node.id))?.data.color ?? '#78a6db'} onChange={event => updateSelectedNodes(node => ({ ...node, data: { ...node.data, color: event.target.value }, style: { ...node.style, background: event.target.value } }))}/></label>
      <button type="button" className="icon-button canvas-batch-action" aria-label="折叠或展开所选节点" title="折叠或展开所选节点" disabled={!selectedNodeIds.length} onClick={() => updateSelectedNodes(node => ({ ...node, data: { ...node.data, collapsed: !node.data.collapsed, height: node.data.collapsed ? 96 : 40 }, style: { ...node.style, minHeight: node.data.collapsed ? 96 : 40 } }))}><ChevronsDownUp size={15}/></button>
      <span className="explorer-count">{nodes.length} 个节点 · {edges.length} 条连接</span>
      {dirty && <span className="canvas-save-state" role="status">未保存</span>}
      {error && dirty && <button type="button" className="retry-layout" onClick={() => void savePending()}><RefreshCw size={13}/>重试</button>}
    </header>
    {preview && <div className="layout-preview" role="status"><span>布局预览 · {preview.algorithm} · 移动 {preview.movedNodes.length} 个节点 · 新增 {preview.addedEdges.length} 条连接 · 冲突 {preview.conflicts.length}</span><button type="button" className="primary-button" disabled={!preview.movedNodes.length} onClick={() => void applyPreview()}>应用</button><button type="button" onClick={() => setPreview(null)}>取消</button>{preview.conflicts.length > 0 && <small>{preview.conflicts.slice(0, 2).join('；')}</small>}</div>}
    {error && <p className="explorer-error" role="alert">{error}</p>}
    <div className="canvas-stage" tabIndex={0} onKeyDown={onKeyDown} onDoubleClick={async event => {
      if (!(event.target as HTMLElement).closest('.react-flow__pane') || !canvas) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const position = flow.current?.screenToFlowPosition({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }) ?? { x: 0, y: 0 };
      if (createKind === 'note') {
        const note = await onCreateNote?.();
        if (note) { await reloadSources(); await makeSourceNode({ sourceType: 'note', sourceId: note.id }, position); }
      } else {
        const entity = await repository.createEntity({ projectId: projectId ?? null, name: '新实体', kind: '概念' });
        await reloadSources();
        await makeSourceNode({ sourceType: 'entity', sourceId: entity.id }, position);
        onEntitySelect(entity);
      }
    }}>
      {loading && <span className="view-loading"><LoaderCircle size={15}/>正在打开画布</span>}
      {canvas ? <ReactFlow nodes={nodes} edges={edges} nodesDraggable={!smallScreen} selectionOnDrag={!smallScreen} onInit={instance => { flow.current = instance; void instance.setViewport(viewportRef.current); }} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connection => void onConnect(connection)} onNodeClick={onNodeClick} onSelectionChange={({ nodes: selectedNodes, edges: selectedEdges }) => { setSelectedNodeIds(selectedNodes.map(node => node.id)); setSelectedEdgeIds(selectedEdges.map(edge => edge.id)); }} onNodeDragStop={(_event, dragged) => {
        const next = nodesRef.current.map(node => node.id === dragged.id ? { ...node, data: { ...node.data, layoutState: 'manual' as const } } : node);
        scheduleSave(next, undefined, [dragged.id]);
      }} onMoveEnd={(_event, nextViewport) => scheduleSave(undefined, nextViewport)} onPaneClick={() => setSelectedNodeIds([])} panOnDrag={[1]} panActivationKeyCode="Space" zoomOnScroll proOptions={{ hideAttribution: true }} defaultViewport={canvas?.viewport ?? initialViewport}>
        <Background color="var(--border)" gap={24}/><Controls/>
      </ReactFlow> : <div className="graph-empty" role="status"><LoaderCircle size={18}/><p>{loading ? '正在打开画布' : '请选择或新建一个画布'}</p></div>}
    </div>
  </section>;
}
