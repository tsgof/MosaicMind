import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Background, Controls, ReactFlow, type Connection, type Edge, type Node, type ReactFlowInstance, useEdgesState, useNodesState } from '@xyflow/react';
import { ChevronsDownUp, ExternalLink, Group, LoaderCircle, Plus, Redo2, RefreshCw, Undo2, WandSparkles, X } from 'lucide-react';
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
function invalidateLoadSequence(sequence: { current: number }, startedAt: number) { sequence.current = Math.max(sequence.current, startedAt) + 1; }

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
  const [connectionSourceId, setConnectionSourceId] = useState('');
  const [connectionTargetId, setConnectionTargetId] = useState('');
  const [selectedSource, setSelectedSource] = useState('');
  const [canvasName, setCanvasName] = useState('知识画布');
  const [creatingCanvas, setCreatingCanvas] = useState(false);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const [addingSource, setAddingSource] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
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
  const activeWrites = useRef(0);
  const failedWrites = useRef(new Set<'create' | 'source' | 'connection'>());
  const loadSequence = useRef(0);
  const loadTarget = useRef<ExplorerCanvas | null>(null);
  const createIntent = useRef<{ input: { projectId: string | null; name: string }; operationId: ReturnType<typeof crypto.randomUUID> } | null>(null);
  const addIntent = useRef<{ canvasId: string; projectId: string | null; source: CanvasSource; position: { x: number; y: number }; operationId: ReturnType<typeof crypto.randomUUID> } | null>(null);
  const connectIntent = useRef<{ canvasId: string; projectId: string | null; sourceNodeId: string; targetNodeId: string; relationId?: string; relationResolved: boolean; operationId: ReturnType<typeof crypto.randomUUID> } | null>(null);
  const layoutIntent = useRef<{ canvasId: string; projectId: string | null; expectedRevision: number; viewport: CanvasViewport; layouts: NodeLayoutInput[]; mode: 'manual' | 'auto'; generation: number; operationId: ReturnType<typeof crypto.randomUUID> } | null>(null);
  nodesRef.current = nodes;
  canvasRef.current = canvas;

  const sourceMap = useMemo(() => new Map(sources.map(source => [`${source.sourceType}:${source.sourceId}`, source])), [sources]);
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 640px)');
    if (!query) return;
    const update = () => setSmallScreen(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const reloadSources = useCallback(async () => {
    if (projectId === undefined) return;
    setSources((await repository.listCanvasSources(projectId, 500)).filter(source => source.sourceType !== 'evidence'));
  }, [projectId, repository]);

  const loadCanvas = useCallback(async (target: ExplorerCanvas) => {
    const sequence = ++loadSequence.current;
    loadTarget.current = target;
    setLoading(true);
    setError(null);
    try {
      const [savedNodes, savedEdges] = await Promise.all([repository.listCanvasNodes(target.id), repository.listCanvasEdges(target.id)]);
      const sourceRows = await repository.listCanvasSources(projectId ?? null, 500);
      if (sequence !== loadSequence.current) return;
      setSources(sourceRows.filter(source => source.sourceType !== 'evidence'));
      const bySource = new Map(sourceRows.map(source => [`${source.sourceType}:${source.sourceId}`, source]));
      const flowNodes = savedNodes.map(node => asFlowNode(node, bySource.get(`${node.source.sourceType}:${node.source.sourceId}`)));
      setNodes(flowNodes);
      nodesRef.current = flowNodes;
      setEdges(savedEdges.map(edge => ({ id: edge.id, source: edge.sourceNodeId, target: edge.targetNodeId, label: edge.label ?? undefined, animated: false, style: { stroke: 'var(--accent)' }, data: { relationId: edge.relationId } })));
      setCanvas(target);
      canvasRef.current = target;
      viewportRef.current = target.viewport;
      setConnectionSourceId('');
      setConnectionTargetId('');
      setDirty(false);
      await refreshHistory();
      loadTarget.current = null;
    } catch (cause) { if (sequence === loadSequence.current) setError(cause instanceof Error ? cause.message : '无法读取画布。'); }
    finally { if (sequence === loadSequence.current) setLoading(false); }
  }, [projectId, repository, setEdges, setNodes, refreshHistory]);

  useEffect(() => {
    if (projectId === undefined) return;
    let active = true;
    const sequence = ++loadSequence.current;
    setCanvas(null);
    setNodes([]);
    setEdges([]);
    setProjectLoaded(false);
    setLoading(true);
    const initialize = async () => {
      try {
        const [rows, sourceRows] = await Promise.all([repository.listCanvases(projectId), repository.listCanvasSources(projectId, 500)]);
        if (!active || sequence !== loadSequence.current) return;
        setCanvases(rows);
        setSources(sourceRows.filter(source => source.sourceType !== 'evidence'));
        setProjectLoaded(true);
        if (rows.length) {
          await loadCanvas(rows[0]!);
        }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : '无法打开项目画布。'); }
      finally { if (active) setLoading(false); }
    };
    void initialize();
    return () => { active = false; invalidateLoadSequence(loadSequence, sequence); if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [projectId, repository, loadCanvas, setNodes, setEdges]);

  const savePending = useCallback(async (): Promise<boolean> => {
    const currentCanvas = canvasRef.current;
    if (!currentCanvas || !dirtyRef.current) return true;
    if (saving.current) { queued.current = true; return false; }
    saving.current = true;
    queued.current = false;
    const intent = layoutIntent.current ??= (() => {
      const dirtyIds = new Set(pendingNodeIds.current);
      const layouts: NodeLayoutInput[] = nodesRef.current.filter(node => dirtyIds.has(node.id)).map(node => ({
        id: node.id, x: node.position.x, y: node.position.y, width: node.data.width, height: node.data.height,
        collapsed: node.data.collapsed, color: node.data.color, groupId: node.data.groupId,
        zIndex: node.data.zIndex, layoutState: node.data.layoutState, revision: node.data.revision,
      }));
      return { canvasId: currentCanvas.id, projectId: projectId ?? null, expectedRevision: currentCanvas.revision, viewport: viewportRef.current, layouts, mode: pendingMode.current, generation: saveGeneration.current, operationId: crypto.randomUUID() };
    })();
    const dirtyIds = new Set(intent.layouts.map(item => item.id));
    const generation = intent.generation;
    const submittedViewport = intent.viewport;
    const submittedLayouts = new Map(intent.layouts.map(({ id, ...layout }) => [id, layout]));
    try {
      setSaveState('saving');
      const saved = await repository.saveCanvasLayout(intent.canvasId, intent.projectId, intent.expectedRevision, intent.viewport, intent.layouts, intent.mode, intent.operationId);
      const revisions = new Map(intent.layouts.map(item => [item.id, item.revision + 1]));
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
      setSaveState(stillDirty ? 'saving' : 'saved');
      await refreshHistory();
      layoutIntent.current = null;
      if (stillDirty && !saveTimer.current) saveTimer.current = setTimeout(() => { saveTimer.current = null; void savePendingRef.current(); }, 450);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '画布布局保存失败。');
      setSaveState('error');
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

  const waitForCanvasWrites = useCallback(async () => {
    while (activeWrites.current > 0) await new Promise<void>(resolve => setTimeout(resolve, 20));
    if (failedWrites.current.size) throw new Error('知识画布存在未完成操作，请先重试当前操作。');
  }, []);

  useEffect(() => {
    const flush = async () => {
      await waitForCanvasWrites();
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
      if (dirtyRef.current) void flush().catch(() => {}).finally(unregister);
      else unregister();
    };
  }, [store, projectId, waitForCanvasWrites]);

  const scheduleSave = useCallback((nextNodes?: CanvasFlowNode[], viewport?: CanvasViewport, changedNodeIds: string[] = []) => {
    if (nextNodes) { nodesRef.current = nextNodes; setNodes(nextNodes); }
    changedNodeIds.forEach(id => pendingNodeIds.current.add(id));
    pendingMode.current = 'manual';
    if (viewport) viewportRef.current = viewport;
    saveGeneration.current += 1;
    dirtyRef.current = true;
    setDirty(true);
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { saveTimer.current = null; void savePending(); }, 450);
  }, [savePending, setNodes]);

  const makeSourceNode = async (source: CanvasSource, position: { x: number; y: number }) => {
    if (!canvas) return;
    if (failedWrites.current.size && !failedWrites.current.has('source')) return;
    if (nodesRef.current.some(node => node.data.source.sourceType === source.sourceType && node.data.source.sourceId === source.sourceId)) { setError('此来源已在当前画布中。'); return; }
    const intent = addIntent.current ??= { canvasId: canvas.id, projectId: projectId ?? null, source, position, operationId: crypto.randomUUID() };
    activeWrites.current += 1;
    failedWrites.current.delete('source');
    setAddingSource(true);
    setError(null);
    try {
      const node = await repository.createCanvasNode({ canvasId: intent.canvasId, nodeType: intent.source.sourceType, source: intent.source, dataJson: '{}', x: intent.position.x, y: intent.position.y, layoutState: 'auto' }, intent.projectId, intent.operationId);
      const title = sourceMap.get(`${source.sourceType}:${source.sourceId}`);
      const added = asFlowNode(node, title);
      setNodes(current => { const next = current.some(item => item.id === added.id) ? current : [...current, added]; nodesRef.current = next; return next; });
      await refreshHistory();
      addIntent.current = null;
      failedWrites.current.delete('source');
      setError(null);
      setSaveState('saved');
    } catch (cause) { failedWrites.current.add('source'); setError(cause instanceof Error ? cause.message : '添加来源节点失败。'); }
    finally { activeWrites.current -= 1; setAddingSource(false); }
  };

  const addSelectedSource = async () => {
    const source = sources.find(item => `${item.sourceType}:${item.sourceId}` === selectedSource);
    if (source && source.sourceType !== 'evidence') await makeSourceNode({ sourceType: source.sourceType, sourceId: source.sourceId }, { x: 40 + nodesRef.current.length % 3 * 280, y: 40 + Math.floor(nodesRef.current.length / 3) * 150 });
  };

  const createNamedCanvas = async () => {
    if (projectId === undefined || !projectLoaded || !canvasName.trim()) return;
    if (failedWrites.current.size && !failedWrites.current.has('create')) return;
    const intent = createIntent.current ??= { input: { projectId, name: canvasName.trim() }, operationId: crypto.randomUUID() };
    activeWrites.current += 1;
    failedWrites.current.delete('create');
    setCreatingCanvas(true);
    setError(null);
    try {
      const created = await repository.createCanvas(intent.input, intent.operationId);
      setCanvases(current => [created, ...current.filter(item => item.id !== created.id)]);
      await loadCanvas(created);
      createIntent.current = null;
      failedWrites.current.delete('create');
    } catch (cause) { failedWrites.current.add('create'); setError(cause instanceof Error ? cause.message : '创建知识画布失败。'); }
    finally { activeWrites.current -= 1; setCreatingCanvas(false); }
  };

  const onConnect = async (connection: Connection) => {
    if (!canvas || !connection.source || !connection.target) return;
    if (failedWrites.current.size && !failedWrites.current.has('connection')) return;
    const source = nodesRef.current.find(node => node.id === connection.source)?.data.source;
    const target = nodesRef.current.find(node => node.id === connection.target)?.data.source;
    setConnecting(true);
    activeWrites.current += 1;
    failedWrites.current.delete('connection');
    try {
      let intent = connectIntent.current;
      if (!intent) {
        intent = connectIntent.current = { canvasId: canvas.id, projectId: projectId ?? null, sourceNodeId: connection.source, targetNodeId: connection.target, relationResolved: false, operationId: crypto.randomUUID() };
      }
      if (!intent.relationResolved) {
        let relationId: string | undefined;
        if (source?.sourceType === 'entity' && target?.sourceType === 'entity') {
          const relations = await repository.listEntityRelations(projectId ?? null, source.sourceId);
          relationId = relations.find(relation => relation.targetEntityId === target.sourceId)?.id;
        }
        intent = { ...intent, ...(relationId ? { relationId } : {}), relationResolved: true };
        connectIntent.current = intent;
      }
      const edge = await repository.createCanvasEdge({ canvasId: intent.canvasId, sourceNodeId: intent.sourceNodeId, targetNodeId: intent.targetNodeId, ...(intent.relationId ? { relationId: intent.relationId } : {}) }, intent.projectId, intent.operationId);
      setEdges(current => current.some(item => item.id === edge.id) ? current : [...current, { id: edge.id, source: edge.sourceNodeId, target: edge.targetNodeId, label: edge.label ?? undefined, style: { stroke: 'var(--border-strong)' } }]);
      await refreshHistory();
      connectIntent.current = null;
      failedWrites.current.delete('connection');
      setError(null);
    } catch (cause) { failedWrites.current.add('connection'); setError(cause instanceof Error ? cause.message : '创建连接失败。'); }
    finally { activeWrites.current -= 1; setConnecting(false); }
  };

  const onNodeClick = (_event: React.MouseEvent, node: CanvasFlowNode) => {
    setSelectedNodeIds([node.id]);
  };

  const openSelectedSource = async () => {
    const node = nodesRef.current.find(item => selectedNodeIds.includes(item.id));
    if (!node) return;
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

  const selectCanvas = async (target: ExplorerCanvas | undefined) => {
    if (!target) return;
    try { await waitForCanvasWrites(); } catch { return; }
    if (dirtyRef.current) {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      if (!await savePendingRef.current() || dirtyRef.current) return;
    }
    await loadCanvas(target);
  };

  const connectSelectedNodes = () => {
    if (connectionSourceId && connectionTargetId && connectionSourceId !== connectionTargetId) {
      void onConnect({ source: connectionSourceId, target: connectionTargetId, sourceHandle: null, targetHandle: null });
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
    if (failedWrites.current.size) return;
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

  const selectedNode = nodes.find(node => selectedNodeIds.includes(node.id));
  const selectedSourceInfo = selectedNode ? sourceMap.get(`${selectedNode.data.source.sourceType}:${selectedNode.data.source.sourceId}`) : undefined;
  return <section className="explorer-view canvas-view" aria-label="知识画布视图">
    <header className="explorer-toolbar canvas-toolbar">
      <strong className="canvas-view-label">知识画布</strong>
      {canvases.length > 0 && <select aria-label="切换知识画布" value={canvas?.id ?? ''} disabled={creatingCanvas || addingSource || connecting || !!createIntent.current || !!addIntent.current || !!connectIntent.current} onChange={event => void selectCanvas(canvases.find(item => item.id === event.target.value))}><option value="">选择画布</option>{canvases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
      <input className="canvas-name-input" aria-label="新知识画布名称" disabled={!!createIntent.current && !creatingCanvas} value={canvasName} maxLength={200} onChange={event => setCanvasName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); void createNamedCanvas(); } }} placeholder="画布名称" />
      <button type="button" className="icon-button" aria-label="新建知识画布" title="新建知识画布" disabled={projectId === undefined || !projectLoaded || loading || !canvasName.trim() || creatingCanvas || (failedWrites.current.size > 0 && !failedWrites.current.has('create'))} onClick={() => void createNamedCanvas()}><Plus size={15}/></button>
      {canvas && <><select aria-label="添加知识来源" value={selectedSource} disabled={addingSource || !!addIntent.current} onChange={event => setSelectedSource(event.target.value)}><option value="">选择项目来源</option>{sources.map(source => <option key={`${source.sourceType}:${source.sourceId}`} value={`${source.sourceType}:${source.sourceId}`}>{source.title} · {source.subtitle}</option>)}</select>
      <button type="button" className="icon-button" aria-label="添加来源节点" title="添加来源节点" disabled={!selectedSource || addingSource || (failedWrites.current.size > 0 && !failedWrites.current.has('source'))} onClick={() => void addSelectedSource()}><Plus size={16}/></button></>}
      <select aria-label="双击空白处创建" value={createKind} onChange={event => setCreateKind(event.target.value as 'entity' | 'note')}><option value="entity">双击创建实体</option><option value="note">双击创建笔记</option></select>
      <button type="button" className="icon-button" aria-label="预览自动布局" title="预览自动布局" disabled={failedWrites.current.size > 0} onClick={computePreview}><WandSparkles size={16}/></button>
      {taskProgress !== null && <><progress className="layout-progress" aria-label="自动布局进度" value={taskProgress} max={1}/><button type="button" className="icon-button" aria-label="取消自动布局" title="取消自动布局" onClick={() => layoutTask.current?.cancel()}><X size={14}/></button></>}
      <button type="button" className="icon-button" aria-label="撤销布局" title="撤销布局" disabled={!undoEntries.length || failedWrites.current.size > 0} onClick={() => void undoLayout()}><Undo2 size={15}/></button>
      <button type="button" className="icon-button" aria-label="重做布局" title="重做布局" disabled={!redoEntries.length || failedWrites.current.size > 0} onClick={() => void redoLayout()}><Redo2 size={15}/></button>
      <button type="button" className="icon-button" aria-label="打开选中来源" title="打开选中来源" disabled={!selectedNodeIds.length || !selectedSourceInfo || failedWrites.current.size > 0} onClick={() => void openSelectedSource()}><ExternalLink size={15}/></button>
      <button type="button" className="icon-button" aria-label="删除选中节点" title="从画布移除选中来源" disabled={!selectedNodeIds.length || failedWrites.current.size > 0} onClick={() => void removeSelected()}><X size={15}/></button>
      <button type="button" className="icon-button" aria-label="删除选中连接" title="删除选中连接" disabled={!selectedEdgeIds.length || failedWrites.current.size > 0} onClick={() => void removeSelectedEdges()}><X size={15}/></button>
      <button type="button" className="icon-button canvas-batch-action" aria-label="分组所选节点" title="分组所选节点" disabled={selectedNodeIds.length < 2 || failedWrites.current.size > 0} onClick={() => { const groupId = crypto.randomUUID(); updateSelectedNodes(node => ({ ...node, data: { ...node.data, groupId } })); }}><Group size={15}/></button>
      <label className="canvas-color-control" title="所选节点颜色"><span className="sr-only">所选节点颜色</span><input type="color" aria-label="所选节点颜色" disabled={!selectedNodeIds.length || failedWrites.current.size > 0} value={nodes.find(node => selectedNodeIds.includes(node.id))?.data.color ?? '#78a6db'} onChange={event => updateSelectedNodes(node => ({ ...node, data: { ...node.data, color: event.target.value }, style: { ...node.style, background: event.target.value } }))}/></label>
      <button type="button" className="icon-button canvas-batch-action" aria-label="折叠或展开所选节点" title="折叠或展开所选节点" disabled={!selectedNodeIds.length || failedWrites.current.size > 0} onClick={() => updateSelectedNodes(node => ({ ...node, data: { ...node.data, collapsed: !node.data.collapsed, height: node.data.collapsed ? 96 : 40 }, style: { ...node.style, minHeight: node.data.collapsed ? 96 : 40 } }))}><ChevronsDownUp size={15}/></button>
      <span className="explorer-count">{nodes.length} 个节点 · {edges.length} 条连接</span>
      {dirty ? <span className="canvas-save-state" role="status">{saveState === 'error' ? '布局保存失败' : saveState === 'saving' ? '正在保存布局' : '布局未保存'}</span> : canvas && <span className="canvas-save-state canvas-saved" role="status">{error ? '操作未完成' : addingSource || connecting || creatingCanvas ? '正在保存' : '已保存'}</span>}
      {(addingSource || connecting || creatingCanvas) && <span className="canvas-save-state" role="status">{creatingCanvas ? '正在创建画布' : addingSource ? '正在添加来源' : '正在创建连接'}</span>}
      {error && <button type="button" className="retry-layout" onClick={() => {
        if (createIntent.current) void createNamedCanvas();
        else if (addIntent.current) void makeSourceNode(addIntent.current.source, addIntent.current.position);
        else if (connectIntent.current) void onConnect({ source: connectIntent.current.sourceNodeId, target: connectIntent.current.targetNodeId, sourceHandle: null, targetHandle: null });
        else if (dirtyRef.current) void savePending();
        else if (loadTarget.current) void loadCanvas(loadTarget.current);
        else if (canvas) void loadCanvas(canvas);
        else if (projectId !== undefined) {
          setLoading(true);
          void Promise.all([repository.listCanvases(projectId), repository.listCanvasSources(projectId, 500)]).then(([rows, sourceRows]) => {
            setCanvases(rows);
            setSources(sourceRows.filter(source => source.sourceType !== 'evidence'));
            setProjectLoaded(true);
            setError(null);
            if (rows[0]) void loadCanvas(rows[0]);
          }).catch(cause => setError(cause instanceof Error ? cause.message : '无法读取项目知识画布。')).finally(() => setLoading(false));
        }
      }}><RefreshCw size={13}/>重试</button>}
    </header>
    {preview && <div className="layout-preview" role="status"><span>布局预览 · {preview.algorithm} · 移动 {preview.movedNodes.length} 个节点 · 新增 {preview.addedEdges.length} 条连接 · 冲突 {preview.conflicts.length}</span><button type="button" className="primary-button" disabled={!preview.movedNodes.length} onClick={() => void applyPreview()}>应用</button><button type="button" onClick={() => setPreview(null)}>取消</button>{preview.conflicts.length > 0 && <small>{preview.conflicts.slice(0, 2).join('；')}</small>}</div>}
    {error && <p className="explorer-error" role="alert">{error}</p>}
    {canvas && <div className="canvas-selection-panel" aria-label="选中来源属性">
      <span>{selectedNode ? selectedSourceInfo ? `${selectedNode.data.title} · ${selectedSourceInfo.subtitle}` : `${selectedNode.data.title} · 来源不可用（${selectedNode.data.source.sourceType} ${selectedNode.data.source.sourceId.slice(0, 8)}）` : '选择画布中的来源查看属性'}</span>
      {selectedNode && <><button type="button" onClick={() => { void flow.current?.setCenter(selectedNode.position.x + selectedNode.data.width / 2, selectedNode.position.y + selectedNode.data.height / 2, { zoom: Math.max(1, flow.current?.getZoom() ?? 1), duration: 160 }); }}>定位</button><button type="button" onClick={() => void openSelectedSource()} disabled={!selectedSourceInfo}>打开来源</button></>}
      <label className="canvas-link-control">连接起点<select aria-label="连接起点" disabled={!!connectIntent.current} value={connectionSourceId} onChange={event => setConnectionSourceId(event.target.value)}><option value="">选择来源</option>{nodes.map(node => <option key={node.id} value={node.id}>{node.data.title}</option>)}</select></label>
      <label className="canvas-link-control">连接终点<select aria-label="连接终点" disabled={!!connectIntent.current} value={connectionTargetId} onChange={event => setConnectionTargetId(event.target.value)}><option value="">选择来源</option>{nodes.map(node => <option key={node.id} value={node.id}>{node.data.title}</option>)}</select></label>
      <button type="button" onClick={connectSelectedNodes} disabled={!connectionSourceId || !connectionTargetId || connectionSourceId === connectionTargetId || connecting || !!connectIntent.current || (failedWrites.current.size > 0 && !failedWrites.current.has('connection'))}>创建连接</button>
    </div>}
    <div className="canvas-stage" tabIndex={0} onKeyDown={onKeyDown} onDoubleClick={async event => {
      if (!(event.target as HTMLElement).closest('.react-flow__pane') || !canvas || failedWrites.current.size) return;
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
      {canvas ? <><ReactFlow nodes={nodes} edges={edges} nodesDraggable={!smallScreen} selectionOnDrag={!smallScreen} onInit={instance => { flow.current = instance; void instance.setViewport(viewportRef.current); }} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connection => void onConnect(connection)} onNodeClick={onNodeClick} onSelectionChange={({ nodes: selectedNodes, edges: selectedEdges }) => { setSelectedNodeIds(selectedNodes.map(node => node.id)); setSelectedEdgeIds(selectedEdges.map(edge => edge.id)); }} onNodeDragStop={(_event, dragged) => {
        const next = nodesRef.current.map(node => node.id === dragged.id ? { ...node, data: { ...node.data, layoutState: 'manual' as const } } : node);
        scheduleSave(next, undefined, [dragged.id]);
      }} onMoveEnd={(_event, nextViewport) => scheduleSave(undefined, nextViewport)} onPaneClick={() => setSelectedNodeIds([])} panOnDrag={[1]} panActivationKeyCode="Space" zoomOnScroll proOptions={{ hideAttribution: true }} defaultViewport={canvas?.viewport ?? initialViewport}>
        <Background color="var(--border)" gap={24}/><Controls/>
      </ReactFlow><div className="canvas-node-list" aria-label="画布来源列表"><span>来源 · {nodes.length}</span>{nodes.map(node => <button type="button" key={node.id} aria-pressed={selectedNodeIds.includes(node.id)} onClick={() => { setSelectedNodeIds([node.id]); void flow.current?.setCenter(node.position.x + node.data.width / 2, node.position.y + node.data.height / 2, { duration: 160 }); }}>{node.data.title} · {sourceMap.has(`${node.data.source.sourceType}:${node.data.source.sourceId}`) ? node.data.source.sourceType : '来源不可用'}</button>)}</div></> : <div className="canvas-empty"><h2>{loading ? '正在读取知识画布…' : canvases.length ? '选择或新建知识画布' : '此项目还没有知识画布'}</h2><p>知识画布只整理项目中的实体、笔记、素材、事件及其来源关系；布局不会改写来源正文。</p>{projectId === undefined ? <span>先选择项目，再创建知识画布。</span> : null}</div>}
    </div>
  </section>;
}
