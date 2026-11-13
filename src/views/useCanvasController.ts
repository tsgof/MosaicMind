import { type Connection } from '@xyflow/react';
import { useCallback, useEffect, useMemo, type KeyboardEvent } from 'react';
import type { CanvasSource, ExplorerCanvas } from '../domain/explorer';
import { runLayoutTask } from '../domain/layoutTask';
import { asFlowNode, initialViewport, type CanvasFlowNode, type CanvasViewProps } from './CanvasViewTypes';
import { useCanvasLoading } from './useCanvasLoading';
import { useCanvasPersistence } from './useCanvasPersistence';
import { useCanvasSessionState } from './useCanvasSessionState';
export function useCanvasController({
  projectId,
  repository,
  store,
  onEntitySelect,
  onRelationSelect,
  onOpenNote,
  onSelectAsset,
  onEventSelect,
  onCreateNote,
}: CanvasViewProps) {
  const session = useCanvasSessionState(repository, projectId);
  const {
    canvases,
    setCanvases,
    canvas,
    sources,
    setSources,
    nodes,
    setNodes,
    onNodesChange,
    edges,
    setEdges,
    onEdgesChange,
    selectedNodeIds,
    setSelectedNodeIds,
    connectionSourceId,
    setConnectionSourceId,
    connectionTargetId,
    setConnectionTargetId,
    selectedSource,
    setSelectedSource,
    canvasName,
    setCanvasName,
    creatingCanvas,
    setCreatingCanvas,
    projectLoaded,
    setProjectLoaded,
    addingSource,
    setAddingSource,
    connecting,
    setConnecting,
    saveState,
    setSaveState,
    createKind,
    setCreateKind,
    error,
    setError,
    dirty,
    setDirty,
    preview,
    setPreview,
    undoEntries,
    redoEntries,
    refreshHistory,
    applyHistory,
    taskProgress,
    setTaskProgress,
    layoutTask,
    loading,
    setLoading,
    smallScreen,
    setSmallScreen,
    selectedEdgeIds,
    setSelectedEdgeIds,
    flow,
    nodesRef,
    viewportRef,
    saveTimer,
    dirtyRef,
    pendingNodeIds,
    pendingMode,
    saveGeneration,
    savePendingRef,
    activeWrites,
    failedWrites,
    loadTarget,
    createIntent,
    addIntent,
    connectIntent,
  } = session;
  const sourceMap = useMemo(
    () => new Map(sources.map((source) => [`${source.sourceType}:${source.sourceId}`, source])),
    [sources],
  );
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 640px)');
    if (!query) return;
    const update = () => setSmallScreen(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [setSmallScreen]);
  const reloadSources = useCallback(async () => {
    if (projectId === undefined) return;
    setSources(
      (await repository.listCanvasSources(projectId, 500)).filter((source) => source.sourceType !== 'evidence'),
    );
  }, [projectId, repository, setSources]);

  const { loadCanvas } = useCanvasLoading(session, { projectId, repository });

  const { savePending, scheduleSave, waitForCanvasWrites } = useCanvasPersistence(session, {
    projectId,
    repository,
    store,
  });
  const makeSourceNode = async (source: CanvasSource, position: { x: number; y: number }) => {
    if (!canvas) return;
    if (failedWrites.current.size && !failedWrites.current.has('source')) return;
    if (
      nodesRef.current.some(
        (node) => node.data.source.sourceType === source.sourceType && node.data.source.sourceId === source.sourceId,
      )
    ) {
      setError('此来源已在当前画布中。');
      return;
    }
    const intent = (addIntent.current ??= {
      canvasId: canvas.id,
      projectId: projectId ?? null,
      source,
      position,
      operationId: crypto.randomUUID(),
    });
    activeWrites.current += 1;
    failedWrites.current.delete('source');
    setAddingSource(true);
    setError(null);
    try {
      const node = await repository.createCanvasNode(
        {
          canvasId: intent.canvasId,
          nodeType: intent.source.sourceType,
          source: intent.source,
          dataJson: '{}',
          x: intent.position.x,
          y: intent.position.y,
          layoutState: 'auto',
        },
        intent.projectId,
        intent.operationId,
      );
      const title = sourceMap.get(`${source.sourceType}:${source.sourceId}`);
      const added = asFlowNode(node, title);
      setNodes((current) => {
        const next = current.some((item) => item.id === added.id) ? current : [...current, added];
        nodesRef.current = next;
        return next;
      });
      await refreshHistory();
      addIntent.current = null;
      failedWrites.current.delete('source');
      setError(null);
      setSaveState('saved');
    } catch (cause) {
      failedWrites.current.add('source');
      setError(cause instanceof Error ? cause.message : '添加来源节点失败。');
    } finally {
      activeWrites.current -= 1;
      setAddingSource(false);
    }
  };

  const addSelectedSource = async () => {
    const source = sources.find((item) => `${item.sourceType}:${item.sourceId}` === selectedSource);
    if (source && source.sourceType !== 'evidence')
      await makeSourceNode(
        { sourceType: source.sourceType, sourceId: source.sourceId },
        { x: 40 + (nodesRef.current.length % 3) * 280, y: 40 + Math.floor(nodesRef.current.length / 3) * 150 },
      );
  };

  const createNamedCanvas = async () => {
    if (projectId === undefined || !projectLoaded || !canvasName.trim()) return;
    if (failedWrites.current.size && !failedWrites.current.has('create')) return;
    const intent = (createIntent.current ??= {
      input: { projectId, name: canvasName.trim() },
      operationId: crypto.randomUUID(),
    });
    activeWrites.current += 1;
    failedWrites.current.delete('create');
    setCreatingCanvas(true);
    setError(null);
    try {
      const created = await repository.createCanvas(intent.input, intent.operationId);
      setCanvases((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      await loadCanvas(created);
      createIntent.current = null;
      failedWrites.current.delete('create');
    } catch (cause) {
      failedWrites.current.add('create');
      setError(cause instanceof Error ? cause.message : '创建知识画布失败。');
    } finally {
      activeWrites.current -= 1;
      setCreatingCanvas(false);
    }
  };

  const onConnect = async (connection: Connection) => {
    if (!canvas || !connection.source || !connection.target) return;
    if (failedWrites.current.size && !failedWrites.current.has('connection')) return;
    const source = nodesRef.current.find((node) => node.id === connection.source)?.data.source;
    const target = nodesRef.current.find((node) => node.id === connection.target)?.data.source;
    setConnecting(true);
    activeWrites.current += 1;
    failedWrites.current.delete('connection');
    try {
      let intent = connectIntent.current;
      if (!intent) {
        intent = connectIntent.current = {
          canvasId: canvas.id,
          projectId: projectId ?? null,
          sourceNodeId: connection.source,
          targetNodeId: connection.target,
          relationResolved: false,
          operationId: crypto.randomUUID(),
        };
      }
      if (!intent.relationResolved) {
        let relationId: string | undefined;
        if (source?.sourceType === 'entity' && target?.sourceType === 'entity') {
          const relations = await repository.listEntityRelations(projectId ?? null, source.sourceId);
          relationId = relations.find((relation) => relation.targetEntityId === target.sourceId)?.id;
        }
        intent = { ...intent, ...(relationId ? { relationId } : {}), relationResolved: true };
        connectIntent.current = intent;
      }
      const edge = await repository.createCanvasEdge(
        {
          canvasId: intent.canvasId,
          sourceNodeId: intent.sourceNodeId,
          targetNodeId: intent.targetNodeId,
          ...(intent.relationId ? { relationId: intent.relationId } : {}),
        },
        intent.projectId,
        intent.operationId,
      );
      setEdges((current) =>
        current.some((item) => item.id === edge.id)
          ? current
          : [
              ...current,
              {
                id: edge.id,
                source: edge.sourceNodeId,
                target: edge.targetNodeId,
                label: edge.label ?? undefined,
                style: { stroke: 'var(--border-strong)' },
              },
            ],
      );
      await refreshHistory();
      connectIntent.current = null;
      failedWrites.current.delete('connection');
      setError(null);
    } catch (cause) {
      failedWrites.current.add('connection');
      setError(cause instanceof Error ? cause.message : '创建连接失败。');
    } finally {
      activeWrites.current -= 1;
      setConnecting(false);
    }
  };

  const onNodeClick = (_event: React.MouseEvent, node: CanvasFlowNode) => {
    setSelectedNodeIds([node.id]);
  };

  const openSelectedSource = async () => {
    const node = nodesRef.current.find((item) => selectedNodeIds.includes(item.id));
    if (!node) return;
    const source = node.data.source;
    if (source.sourceType === 'entity') {
      void repository
        .getEntity(projectId ?? null, source.sourceId)
        .then(onEntitySelect)
        .catch((cause) => setError(cause instanceof Error ? cause.message : '实体来源不可用。'));
    } else if (source.sourceType === 'relation') {
      void repository
        .getRelation(projectId ?? null, source.sourceId)
        .then((relation) => onRelationSelect?.(relation))
        .catch((cause) => setError(cause instanceof Error ? cause.message : '关系来源不可用。'));
    } else if (source.sourceType === 'note') onOpenNote?.(source.sourceId);
    else if (source.sourceType === 'asset') onSelectAsset?.(source.sourceId);
    else if (source.sourceType === 'event') {
      void repository
        .getTimelineEvent(projectId ?? null, source.sourceId)
        .then((event) => {
          onEventSelect?.(event);
          const entityLink = event.sourceLinks.find((link) => link.sourceType === 'entity');
          if (entityLink) return repository.getEntity(projectId ?? null, entityLink.sourceId).then(onEntitySelect);
          if (event.sourceLinks[0]?.sourceType === 'note') onOpenNote?.(event.sourceLinks[0].sourceId);
          if (event.sourceLinks[0]?.sourceType === 'asset') onSelectAsset?.(event.sourceLinks[0].sourceId);
        })
        .catch((cause) => setError(cause instanceof Error ? cause.message : '事件来源不可用。'));
    }
  };

  const selectCanvas = async (target: ExplorerCanvas | undefined) => {
    if (!target) return;
    try {
      await waitForCanvasWrites();
    } catch {
      return;
    }
    if (dirtyRef.current) {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (!(await savePendingRef.current()) || dirtyRef.current) return;
    }
    await loadCanvas(target);
  };

  const connectSelectedNodes = () => {
    if (connectionSourceId && connectionTargetId && connectionSourceId !== connectionTargetId) {
      void onConnect({
        source: connectionSourceId,
        target: connectionTargetId,
        sourceHandle: null,
        targetHandle: null,
      });
    }
  };

  const removeSelected = async () => {
    if (!canvas || !selectedNodeIds.length) return;
    const selected = nodesRef.current.filter((node) => selectedNodeIds.includes(node.id));
    for (const node of selected)
      await repository.deleteCanvasNode(canvas.id, projectId ?? null, node.id, node.data.revision);
    await refreshHistory();
    const ids = new Set(selected.map((node) => node.id));
    setNodes((current) => current.filter((node) => !ids.has(node.id)));
    nodesRef.current = nodesRef.current.filter((node) => !ids.has(node.id));
    setEdges((current) => current.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target)));
    setSelectedNodeIds([]);
  };

  const updateSelectedNodes = (update: (node: CanvasFlowNode) => CanvasFlowNode) => {
    const ids = new Set(selectedNodeIds);
    const next = nodesRef.current.map((node) => (ids.has(node.id) ? update(node) : node));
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
      task = runLayoutTask(
        {
          algorithm: 'canvas-grid',
          edges: edges.map((edge) => ({ source: edge.source, target: edge.target })),
          nodes: nodes.map((node) => ({
            id: node.id,
            x: node.position.x,
            y: node.position.y,
            width: node.data.width,
            height: node.data.height,
            movable: node.data.layoutState === 'auto',
          })),
        },
        setTaskProgress,
      );
      layoutTask.current = task;
      setPreview(await task.promise);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError'))
        setError(cause instanceof Error ? cause.message : '布局计算失败。');
    } finally {
      if (layoutTask.current === task) {
        layoutTask.current = null;
        setTaskProgress(null);
      }
    }
  };

  const applyPreview = async () => {
    if (!canvas || !preview) return;
    if (dirtyRef.current) {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (!(await savePendingRef.current()) || dirtyRef.current) return;
    }
    const movableIds = new Set(
      nodesRef.current.filter((node) => node.data.layoutState === 'auto').map((node) => node.id),
    );
    const applicableMoves = preview.movedNodes.filter((item) => movableIds.has(item.nodeId));
    const positions = new Map(applicableMoves.map((item) => [item.nodeId, item.to]));
    const next = nodesRef.current.map((node) => {
      const position = positions.get(node.id);
      return position ? { ...node, position } : node;
    });
    const changedIds = applicableMoves.map((item) => item.nodeId);
    pendingMode.current = 'auto';
    setNodes(next);
    nodesRef.current = next;
    changedIds.forEach((id) => pendingNodeIds.current.add(id));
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '撤销布局失败。');
    }
  };
  const redoLayout = async () => {
    if (!canvas || !redoEntries.length) return;
    try {
      await applyHistory('redo');
      await loadCanvas(canvas);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '重做布局失败。');
    }
  };

  const removeSelectedEdges = async () => {
    if (!canvas || !selectedEdgeIds.length) return;
    const selected = await repository.listCanvasEdges(canvas.id);
    for (const edge of selected.filter((item) => selectedEdgeIds.includes(item.id))) {
      await repository.deleteCanvasEdge(canvas.id, projectId ?? null, edge.id);
    }
    await refreshHistory();
    setEdges((current) => current.filter((edge) => !selectedEdgeIds.includes(edge.id)));
    setSelectedEdgeIds([]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('input,button,select,textarea,[contenteditable="true"]')) return;
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      void flow.current?.fitView({ padding: 0.18, duration: 160 });
    }
    if (event.key === '0') {
      event.preventDefault();
      void flow.current?.setViewport(initialViewport, { duration: 160 });
      scheduleSave(undefined, initialViewport);
    }
    if (event.code === 'Space') event.preventDefault();
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedNodeIds.length) {
      event.preventDefault();
      void removeSelected();
    }
  };

  const selectedNode = nodes.find((node) => selectedNodeIds.includes(node.id));
  const selectedSourceInfo = selectedNode
    ? sourceMap.get(`${selectedNode.data.source.sourceType}:${selectedNode.data.source.sourceId}`)
    : undefined;

  return {
    canvases,
    setCanvases,
    canvas,
    sources,
    setSources,
    nodes,
    onNodesChange,
    edges,
    onEdgesChange,
    selectedNodeIds,
    setSelectedNodeIds,
    connectionSourceId,
    setConnectionSourceId,
    connectionTargetId,
    setConnectionTargetId,
    selectedSource,
    setSelectedSource,
    canvasName,
    setCanvasName,
    creatingCanvas,
    projectLoaded,
    setProjectLoaded,
    addingSource,
    connecting,
    saveState,
    createKind,
    setCreateKind,
    error,
    setError,
    dirty,
    preview,
    setPreview,
    undoEntries,
    redoEntries,
    taskProgress,
    layoutTask,
    loading,
    setLoading,
    smallScreen,
    selectedEdgeIds,
    setSelectedEdgeIds,
    flow,
    nodesRef,
    viewportRef,
    dirtyRef,
    failedWrites,
    loadTarget,
    createIntent,
    addIntent,
    connectIntent,
    sourceMap,
    reloadSources,
    loadCanvas,
    savePending,
    scheduleSave,
    makeSourceNode,
    addSelectedSource,
    createNamedCanvas,
    onConnect,
    onNodeClick,
    openSelectedSource,
    selectCanvas,
    connectSelectedNodes,
    removeSelected,
    updateSelectedNodes,
    computePreview,
    applyPreview,
    undoLayout,
    redoLayout,
    removeSelectedEdges,
    onKeyDown,
    selectedNode,
    selectedSourceInfo,
    projectId,
    repository,
    onEntitySelect,
    onCreateNote,
  };
}
