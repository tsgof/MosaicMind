import { useCallback, useEffect } from 'react';
import type { CanvasViewport, NodeLayoutInput } from '../domain/explorer';
import { type CanvasFlowNode, type CanvasViewProps } from './CanvasViewTypes';
import type { useCanvasSessionState } from './useCanvasSessionState';
export function useCanvasPersistence(
  session: ReturnType<typeof useCanvasSessionState>,
  { projectId, repository, store }: Pick<CanvasViewProps, 'projectId' | 'repository' | 'store'>,
) {
  const {
    setCanvas,
    setNodes,
    setSaveState,
    setError,
    setDirty,
    refreshHistory,
    canvasRef,
    nodesRef,
    viewportRef,
    saveTimer,
    saving,
    queued,
    dirtyRef,
    flushFailureRef,
    pendingNodeIds,
    pendingMode,
    saveGeneration,
    savePendingRef,
    activeWrites,
    failedWrites,
    layoutIntent,
  } = session;
  const savePending = useCallback(async (): Promise<boolean> => {
    const currentCanvas = canvasRef.current;
    if (!currentCanvas || !dirtyRef.current) return true;
    if (saving.current) {
      queued.current = true;
      return false;
    }
    saving.current = true;
    queued.current = false;
    const intent = (layoutIntent.current ??= (() => {
      const dirtyIds = new Set(pendingNodeIds.current);
      const layouts: NodeLayoutInput[] = nodesRef.current
        .filter((node) => dirtyIds.has(node.id))
        .map((node) => ({
          id: node.id,
          x: node.position.x,
          y: node.position.y,
          width: node.data.width,
          height: node.data.height,
          collapsed: node.data.collapsed,
          color: node.data.color,
          groupId: node.data.groupId,
          zIndex: node.data.zIndex,
          layoutState: node.data.layoutState,
          revision: node.data.revision,
        }));
      return {
        canvasId: currentCanvas.id,
        projectId: projectId ?? null,
        expectedRevision: currentCanvas.revision,
        viewport: viewportRef.current,
        layouts,
        mode: pendingMode.current,
        generation: saveGeneration.current,
        operationId: crypto.randomUUID(),
      };
    })());
    const dirtyIds = new Set(intent.layouts.map((item) => item.id));
    const generation = intent.generation;
    const submittedViewport = intent.viewport;
    const submittedLayouts = new Map(intent.layouts.map(({ id, ...layout }) => [id, layout]));
    try {
      setSaveState('saving');
      const saved = await repository.saveCanvasLayout(
        intent.canvasId,
        intent.projectId,
        intent.expectedRevision,
        intent.viewport,
        intent.layouts,
        intent.mode,
        intent.operationId,
      );
      const revisions = new Map(intent.layouts.map((item) => [item.id, item.revision + 1]));
      for (const id of dirtyIds) {
        const current = nodesRef.current.find((node) => node.id === id);
        const submitted = submittedLayouts.get(id);
        if (
          current &&
          submitted &&
          current.position.x === submitted.x &&
          current.position.y === submitted.y &&
          current.data.layoutState === submitted.layoutState &&
          current.data.width === submitted.width &&
          current.data.height === submitted.height &&
          current.data.collapsed === submitted.collapsed &&
          current.data.color === submitted.color &&
          current.data.groupId === submitted.groupId &&
          current.data.zIndex === submitted.zIndex
        )
          pendingNodeIds.current.delete(id);
      }
      const revisionedNodes = nodesRef.current.map((node) => ({
        ...node,
        data: { ...node.data, revision: revisions.get(node.id) ?? node.data.revision },
      }));
      nodesRef.current = revisionedNodes;
      setNodes(revisionedNodes);
      setCanvas(saved);
      canvasRef.current = saved;
      const viewportStillCurrent =
        viewportRef.current.x === submittedViewport.x &&
        viewportRef.current.y === submittedViewport.y &&
        viewportRef.current.zoom === submittedViewport.zoom;
      const stillDirty =
        pendingNodeIds.current.size > 0 || !viewportStillCurrent || saveGeneration.current !== generation;
      setDirty(stillDirty);
      dirtyRef.current = stillDirty;
      if (!stillDirty) pendingMode.current = 'manual';
      flushFailureRef.current = false;
      setError(null);
      setSaveState(stillDirty ? 'saving' : 'saved');
      await refreshHistory();
      layoutIntent.current = null;
      if (stillDirty && !saveTimer.current)
        saveTimer.current = setTimeout(() => {
          saveTimer.current = null;
          void savePendingRef.current();
        }, 450);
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
  }, [
    canvasRef,
    dirtyRef,
    saving,
    queued,
    layoutIntent,
    pendingNodeIds,
    nodesRef,
    projectId,
    viewportRef,
    pendingMode,
    saveGeneration,
    setSaveState,
    repository,
    setNodes,
    setCanvas,
    setDirty,
    flushFailureRef,
    setError,
    refreshHistory,
    saveTimer,
    savePendingRef,
  ]);
  savePendingRef.current = savePending;

  const waitForCanvasWrites = useCallback(async () => {
    while (activeWrites.current > 0) await new Promise<void>((resolve) => setTimeout(resolve, 20));
    if (failedWrites.current.size) throw new Error('知识画布存在未完成操作，请先重试当前操作。');
  }, [activeWrites, failedWrites]);

  useEffect(() => {
    const flush = async () => {
      await waitForCanvasWrites();
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      while (dirtyRef.current || saving.current) {
        if (dirtyRef.current && !saving.current) await savePendingRef.current();
        else await new Promise<void>((resolve) => setTimeout(resolve, 20));
        if (flushFailureRef.current) throw new Error('画布布局保存失败，请使用“重试”后再关闭窗口。');
      }
      if (dirtyRef.current) throw new Error('画布布局尚未保存。');
    };
    const unregister = store.getState().registerFlush(`canvas:${projectId ?? 'unassigned'}`, flush);
    return () => {
      if (dirtyRef.current)
        void flush()
          .catch(() => {})
          .finally(unregister);
      else unregister();
    };
  }, [store, projectId, waitForCanvasWrites, saveTimer, dirtyRef, saving, savePendingRef, flushFailureRef]);

  const scheduleSave = useCallback(
    (nextNodes?: CanvasFlowNode[], viewport?: CanvasViewport, changedNodeIds: string[] = []) => {
      if (nextNodes) {
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
      }
      changedNodeIds.forEach((id) => pendingNodeIds.current.add(id));
      pendingMode.current = 'manual';
      if (viewport) viewportRef.current = viewport;
      saveGeneration.current += 1;
      dirtyRef.current = true;
      setDirty(true);
      setSaveState('saving');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        void savePending();
      }, 450);
    },
    [
      dirtyRef,
      nodesRef,
      pendingMode,
      pendingNodeIds,
      saveGeneration,
      savePending,
      saveTimer,
      setDirty,
      setNodes,
      setSaveState,
      viewportRef,
    ],
  );

  return { savePending, scheduleSave, waitForCanvasWrites };
}
