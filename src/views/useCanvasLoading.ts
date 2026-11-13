import { useCallback, useEffect, useEffectEvent } from 'react';
import type { ExplorerCanvas } from '../domain/explorer';
import { asFlowNode, invalidateLoadSequence, type CanvasViewProps } from './CanvasViewTypes';
import type { useCanvasSessionState } from './useCanvasSessionState';

export function useCanvasLoading(
  session: ReturnType<typeof useCanvasSessionState>,
  { projectId, repository }: Pick<CanvasViewProps, 'projectId' | 'repository'>,
) {
  const {
    loadSequence,
    loadTarget,
    setLoading,
    setError,
    setSources,
    setNodes,
    nodesRef,
    setEdges,
    setCanvas,
    canvasRef,
    viewportRef,
    setConnectionSourceId,
    setConnectionTargetId,
    setDirty,
    refreshHistory,
    setProjectLoaded,
    setCanvases,
    saveTimer,
  } = session;
  const loadCanvas = useCallback(
    async (target: ExplorerCanvas) => {
      const sequence = ++loadSequence.current;
      loadTarget.current = target;
      setLoading(true);
      setError(null);
      try {
        const [savedNodes, savedEdges] = await Promise.all([
          repository.listCanvasNodes(target.id),
          repository.listCanvasEdges(target.id),
        ]);
        const sourceRows = await repository.listCanvasSources(projectId ?? null, 500);
        if (sequence !== loadSequence.current) return;
        setSources(sourceRows.filter((source) => source.sourceType !== 'evidence'));
        const bySource = new Map(sourceRows.map((source) => [`${source.sourceType}:${source.sourceId}`, source]));
        const flowNodes = savedNodes.map((node) =>
          asFlowNode(node, bySource.get(`${node.source.sourceType}:${node.source.sourceId}`)),
        );
        setNodes(flowNodes);
        nodesRef.current = flowNodes;
        setEdges(
          savedEdges.map((edge) => ({
            id: edge.id,
            source: edge.sourceNodeId,
            target: edge.targetNodeId,
            label: edge.label ?? undefined,
            animated: false,
            style: { stroke: 'var(--accent)' },
            data: { relationId: edge.relationId },
          })),
        );
        setCanvas(target);
        canvasRef.current = target;
        viewportRef.current = target.viewport;
        setConnectionSourceId('');
        setConnectionTargetId('');
        setDirty(false);
        await refreshHistory();
        loadTarget.current = null;
      } catch (cause) {
        if (sequence === loadSequence.current) setError(cause instanceof Error ? cause.message : '无法读取画布。');
      } finally {
        if (sequence === loadSequence.current) setLoading(false);
      }
    },
    [
      loadSequence,
      loadTarget,
      setLoading,
      setError,
      repository,
      projectId,
      setSources,
      setNodes,
      nodesRef,
      setEdges,
      setCanvas,
      canvasRef,
      viewportRef,
      setConnectionSourceId,
      setConnectionTargetId,
      setDirty,
      refreshHistory,
    ],
  );

  // Changing the active canvas changes the history scope, not the project session.
  const loadInitialCanvas = useEffectEvent((target: ExplorerCanvas) => loadCanvas(target));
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
        const [rows, sourceRows] = await Promise.all([
          repository.listCanvases(projectId),
          repository.listCanvasSources(projectId, 500),
        ]);
        if (!active || sequence !== loadSequence.current) return;
        setCanvases(rows);
        setSources(sourceRows.filter((source) => source.sourceType !== 'evidence'));
        setProjectLoaded(true);
        if (rows.length) {
          await loadInitialCanvas(rows[0]!);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : '无法打开项目画布。');
      } finally {
        if (active) setLoading(false);
      }
    };
    void initialize();
    const pendingSave = saveTimer;
    return () => {
      active = false;
      invalidateLoadSequence(loadSequence, sequence);
      if (pendingSave.current) clearTimeout(pendingSave.current);
    };
  }, [
    projectId,
    repository,
    setNodes,
    setEdges,
    loadSequence,
    setCanvas,
    setProjectLoaded,
    setLoading,
    setCanvases,
    setSources,
    setError,
    saveTimer,
  ]);

  return { loadCanvas };
}
