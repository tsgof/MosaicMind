import { useEdgesState, useNodesState, type Edge, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { ExplorerEntity, LayoutPreview, MindmapNodeLayout, MindmapNodeLayoutInput } from '../domain/explorer';
import { projectMindmapTreeRelations } from '../domain/explorerLayout';
import { runLayoutTask } from '../domain/layoutTask';
import { useExplorerHistory } from '../state/useExplorerHistory';
import { MindMapNode } from './KnowledgeMindmapNode';
import { type KnowledgeViewsProps, type MindMapNodeData } from './KnowledgeViewTypes';
export function useKnowledgeMindmap({
  repository,
  store,
  projectId,
  onEntitySelect,
}: Omit<KnowledgeViewsProps, 'view' | 'onRelationSelect'>) {
  const state = useStore(store);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<MindMapNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [layoutPreview, setLayoutPreview] = useState<LayoutPreview | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const {
    undoEntries,
    redoEntries,
    refresh: refreshHistory,
    apply: applyHistory,
  } = useExplorerHistory(repository, projectId, 'mindmap', projectId ?? null);
  const [taskProgress, setTaskProgress] = useState<number | null>(null);
  const layoutTask = useRef<ReturnType<typeof runLayoutTask> | null>(null);
  useEffect(() => () => layoutTask.current?.cancel(), []);
  const [smallScreen, setSmallScreen] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches,
  );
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
  const root = entities.find((entity) => entity.id === state.focusEntityId) ?? entities[0];
  const treeRelations = useMemo(() => {
    return root ? projectMindmapTreeRelations(root.id, entities, relations) : [];
  }, [root, entities, relations]);

  const persistMindmapDraft = useCallback(async (): Promise<boolean> => {
    const layouts = draftLayouts.current;
    if (!layouts?.length) return true;
    if (draftSaving.current) {
      draftQueued.current = true;
      return false;
    }
    const submitted = layouts.map((layout) => ({ ...layout }));
    const generation = draftGeneration.current;
    const command = draftCommand.current;
    const mode = draftMode.current;
    draftCommand.current = null;
    draftSaving.current = true;
    try {
      const saved = await repository.saveMindmapLayouts(projectId ?? null, submitted, mode);
      const byId = new Map(saved.map((layout) => [layout.entityId, layout]));
      const revisionedNodes = nodesRef.current.map((node) => {
        const layout = byId.get(node.id);
        return layout
          ? {
              ...node,
              position: { x: layout.x, y: layout.y },
              data: { ...node.data, layoutState: layout.layoutState, revision: layout.revision },
            }
          : node;
      });
      nodesRef.current = revisionedNodes;
      setNodes(revisionedNodes);
      if (command) await refreshHistory();
      const newer = draftGeneration.current !== generation;
      const remaining = newer
        ? (draftLayouts.current ?? []).flatMap((layout) => {
            const persisted = byId.get(layout.entityId);
            const submittedLayout = submitted.find((item) => item.entityId === layout.entityId);
            const unchanged =
              submittedLayout &&
              layout.x === submittedLayout.x &&
              layout.y === submittedLayout.y &&
              layout.layoutState === submittedLayout.layoutState;
            return unchanged ? [] : [{ ...layout, revision: persisted?.revision ?? layout.revision }];
          })
        : [];
      draftLayouts.current = remaining.length ? remaining : null;
      if (!remaining.length) setLayoutDirty(false);
      else setLayoutDirty(true);
      setLayoutError(null);
      if (remaining.length) {
        if (draftTimer.current) clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => {
          draftTimer.current = null;
          void persistMindmapDraft();
        }, 400);
      }
      return remaining.length === 0;
    } catch (cause) {
      const newerCommand = draftCommand.current as { before: MindmapNodeLayout[]; after: MindmapNodeLayout[] } | null;
      if (draftGeneration.current !== generation && command && newerCommand)
        draftCommand.current = { before: command.before, after: newerCommand.after };
      setLayoutDirty(true);
      setLayoutError(cause instanceof Error ? cause.message : '布局保存失败；本地草稿仍可重试。');
      return false;
    } finally {
      draftSaving.current = false;
      if (draftQueued.current) {
        draftQueued.current = false;
        if (draftTimer.current) clearTimeout(draftTimer.current);
        draftTimer.current = setTimeout(() => {
          draftTimer.current = null;
          void persistMindmapDraft();
        }, 0);
      }
    }
  }, [repository, projectId, setNodes, refreshHistory]);

  function scheduleMindmapSave() {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => {
      draftTimer.current = null;
      void persistMindmapDraft();
    }, 400);
  }
  const queueMindmapDraft = (
    layouts: MindmapNodeLayoutInput[],
    mode: 'manual' | 'auto',
    command: { before: MindmapNodeLayout[]; after: MindmapNodeLayout[] },
  ) => {
    const merged = new Map((draftLayouts.current ?? []).map((layout) => [layout.entityId, layout]));
    layouts.forEach((layout) => merged.set(layout.entityId, layout));
    draftLayouts.current = [...merged.values()];
    draftMode.current = mode;
    draftGeneration.current += 1;
    draftCommand.current = draftCommand.current
      ? { before: draftCommand.current.before, after: command.after }
      : command;
    setLayoutDirty(true);
    scheduleMindmapSave();
  };

  useEffect(() => {
    const unregister = store.getState().registerFlush(`mindmap:${projectId ?? 'unassigned'}`, async () => {
      if (draftTimer.current) {
        clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
      while (draftLayouts.current?.length || draftSaving.current) {
        if (draftSaving.current) await new Promise<void>((resolve) => setTimeout(resolve, 20));
        else if (!(await persistMindmapDraft())) throw new Error('思维导图布局保存失败，请重试后再关闭窗口。');
      }
    });
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
      if (draftLayouts.current) void persistMindmapDraft().finally(unregister);
      else unregister();
    };
  }, [projectId, store, persistMindmapDraft]);
  const createNode = useCallback(
    async (parent: ExplorerEntity) => {
      const result = await repository.createMindmapNode(projectId ?? null, parent.id, '新实体');
      await refreshHistory();
      await store.getState().focus(parent.id, 2);
      onEntitySelect(result.entity);
      setEditingId(result.entity.id);
    },
    [repository, projectId, store, onEntitySelect, refreshHistory],
  );
  const rename = useCallback(
    async (entity: ExplorerEntity, name: string) => {
      await repository.renameEntity(projectId ?? null, entity.id, name, entity.revision);
      await refreshHistory();
      await store.getState().focus(state.focusEntityId, 2);
    },
    [repository, projectId, store, state.focusEntityId, refreshHistory],
  );
  const remove = useCallback(
    async (entity: ExplorerEntity) => {
      await repository.deleteEntity(projectId ?? null, entity.id, entity.revision);
      await refreshHistory();
      await store.getState().focus(state.focusEntityId === entity.id ? null : state.focusEntityId, 2);
    },
    [repository, projectId, store, state.focusEntityId, refreshHistory],
  );

  useEffect(() => {
    if (!root) {
      setNodes([]);
      setEdges([]);
      return;
    }
    const children = new Map<string, string[]>();
    treeRelations.forEach((relation) =>
      children.set(relation.sourceEntityId, [
        ...(children.get(relation.sourceEntityId) ?? []),
        relation.targetEntityId,
      ]),
    );
    const visited = new Set<string>();
    const positions = new Map<string, { x: number; y: number }>();
    let nextRow = 0;
    const walk = (id: string, depth: number): number => {
      if (visited.has(id)) return positions.has(id) ? positions.get(id)!.y / 120 : nextRow++;
      visited.add(id);
      const childRows = (children.get(id) ?? []).map((child) => walk(child, depth + 1));
      const row = childRows.length ? (childRows[0]! + childRows[childRows.length - 1]!) / 2 : nextRow++;
      positions.set(id, { x: depth * 250, y: row * 120 });
      return row;
    };
    walk(root.id, 0);
    const visible = entities.filter((entity) => positions.has(entity.id));
    let alive = true;
    void repository
      .listMindmapLayouts(
        projectId ?? null,
        visible.map((entity) => entity.id),
      )
      .then((layouts) => {
        if (!alive) return;
        const layoutById = new Map(layouts.map((layout) => [layout.entityId, layout]));
        setNodes(
          visible.map((entity) => {
            const saved = layoutById.get(entity.id);
            const draft = draftLayouts.current?.find((layout) => layout.entityId === entity.id);
            const current = nodesRef.current.find((node) => node.id === entity.id);
            return {
              id: entity.id,
              type: 'mindmap',
              position: saved ? { x: saved.x, y: saved.y } : positions.get(entity.id)!,
              data: {
                entity,
                onChoose: onEntitySelect,
                onCreateChild: (parent) => void createNode(parent),
                onCreateSibling: (sibling) =>
                  void repository.createMindmapSibling(projectId ?? null, sibling.id, '新实体').then((result) => {
                    void store.getState().focus(result.relation ? root.id : result.entity.id, 2);
                    onEntitySelect(result.entity);
                    setEditingId(result.entity.id);
                  }),
                onRename: (item, name) => void rename(item, name),
                onDelete: (item) => void remove(item),
                editing: editingId === entity.id,
                onEditing: setEditingId,
                layoutState: draft?.layoutState ?? current?.data.layoutState ?? saved?.layoutState ?? 'auto',
                revision: saved?.revision ?? current?.data.revision ?? 1,
              },
            };
          }),
        );
        if (!draftLayouts.current?.length) setLayoutDirty(false);
      })
      .catch((cause) => setLayoutError(cause instanceof Error ? cause.message : '无法读取思维导图布局。'));
    setEdges(
      treeRelations
        .filter(
          (relation) =>
            visible.some((entity) => entity.id === relation.sourceEntityId) &&
            visible.some((entity) => entity.id === relation.targetEntityId),
        )
        .map((relation) => ({
          id: relation.id,
          source: relation.sourceEntityId,
          target: relation.targetEntityId,
          label: relation.kind,
          type: 'smoothstep',
          animated: false,
        })),
    );
    return () => {
      alive = false;
    };
  }, [
    root,
    entities,
    relations,
    treeRelations,
    editingId,
    onEntitySelect,
    createNode,
    rename,
    remove,
    repository,
    projectId,
    store,
    setNodes,
    setEdges,
  ]);

  const previewAutomaticLayout = async () => {
    layoutTask.current?.cancel();
    layoutTask.current = null;
    setLayoutPreview(null);
    setTaskProgress(0);
    let task: ReturnType<typeof runLayoutTask> | null = null;
    try {
      task = runLayoutTask(
        {
          algorithm: 'mindmap-tree',
          nodes: nodes.map((node) => ({
            id: node.id,
            x: node.position.x,
            y: node.position.y,
            width: 180,
            height: 80,
            movable: node.data.layoutState === 'auto',
          })),
          edges: edges.map((edge) => ({ source: edge.source, target: edge.target })),
        },
        setTaskProgress,
      );
      layoutTask.current = task;
      setLayoutPreview(await task.promise);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError'))
        setLayoutError(cause instanceof Error ? cause.message : '布局计算失败。');
    } finally {
      if (layoutTask.current === task) {
        layoutTask.current = null;
        setTaskProgress(null);
      }
    }
  };
  const applyAutomaticLayout = async () => {
    if (!layoutPreview) return;
    if (draftTimer.current) {
      clearTimeout(draftTimer.current);
      draftTimer.current = null;
    }
    if (draftLayouts.current?.length && !(await persistMindmapDraft())) return;
    const movableIds = new Set(
      nodesRef.current.filter((node) => node.data.layoutState === 'auto').map((node) => node.id),
    );
    const applicableMoves = layoutPreview.movedNodes.filter((item) => movableIds.has(item.nodeId));
    const moved = new Map(applicableMoves.map((item) => [item.nodeId, item.to]));
    const before = nodesRef.current.map((node) => ({
      entityId: node.id,
      x: node.position.x,
      y: node.position.y,
      layoutState: node.data.layoutState,
      revision: node.data.revision,
    }));
    const next = nodesRef.current.map((node) =>
      moved.has(node.id) ? { ...node, position: moved.get(node.id)! } : node,
    );
    nodesRef.current = next;
    setNodes(next);
    setLayoutDirty(true);
    const movedIds = new Set(applicableMoves.map((item) => item.nodeId));
    const layouts = next
      .filter((node) => movedIds.has(node.id))
      .map((node) => ({
        entityId: node.id,
        x: node.position.x,
        y: node.position.y,
        layoutState: 'auto' as const,
        revision: node.data.revision,
      }));
    queueMindmapDraft(layouts, 'auto', {
      before,
      after: next.map((node) => ({
        entityId: node.id,
        x: node.position.x,
        y: node.position.y,
        layoutState: node.data.layoutState,
        revision: node.data.revision,
      })),
    });
    if (await persistMindmapDraft()) setLayoutPreview(null);
  };

  const onNodeDragStart = () => {
    dragOrigin.current = nodes.map((node) => ({
      entityId: node.id,
      x: node.position.x,
      y: node.position.y,
      layoutState: node.data.layoutState,
      revision: node.data.revision,
    }));
  };
  const onNodeDragStop = (_event: MouseEvent | TouchEvent, dragged: Node<MindMapNodeData>) => {
    const before =
      dragOrigin.current ??
      nodesRef.current.map((node) => ({
        entityId: node.id,
        x: node.position.x,
        y: node.position.y,
        layoutState: node.data.layoutState,
        revision: node.data.revision,
      }));
    dragOrigin.current = null;
    const current = nodesRef.current.find((node) => node.id === dragged.id);
    if (!current) return;
    const next = nodesRef.current.map((node) =>
      node.id === dragged.id
        ? { ...node, position: dragged.position, data: { ...node.data, layoutState: 'manual' as const } }
        : node,
    );
    nodesRef.current = next;
    setNodes(next);
    setLayoutDirty(true);
    queueMindmapDraft(
      [
        {
          entityId: dragged.id,
          x: dragged.position.x,
          y: dragged.position.y,
          layoutState: 'manual',
          revision: current.data.revision,
        },
      ],
      'manual',
      {
        before,
        after: next.map((node) => ({
          entityId: node.id,
          x: node.position.x,
          y: node.position.y,
          layoutState: node.data.layoutState,
          revision: node.data.revision,
        })),
      },
    );
  };

  const createTreeRelation = async (connection: { source?: string | null; target?: string | null }) => {
    if (!connection.source || !connection.target) return;
    try {
      await repository.createRelation(
        {
          projectId: projectId ?? null,
          sourceEntityId: connection.source,
          targetEntityId: connection.target,
          kind: '层级',
          hierarchy: true,
          confirmation: 'confirmed',
        },
        crypto.randomUUID(),
        'mindmap',
      );
      await refreshHistory();
      await store.getState().focus(root?.id ?? connection.source, 2);
    } catch (cause) {
      setLayoutError(cause instanceof Error ? cause.message : '无法创建层级关系。');
    }
  };

  const undoMindmap = async () => {
    if (!undoEntries.length) return;
    try {
      await applyHistory('undo');
      await store.getState().focus(state.focusEntityId, 2);
    } catch (cause) {
      setLayoutError(cause instanceof Error ? cause.message : '撤销布局失败。');
    }
  };
  const redoMindmap = async () => {
    if (!redoEntries.length) return;
    try {
      await applyHistory('redo');
      await store.getState().focus(state.focusEntityId, 2);
    } catch (cause) {
      setLayoutError(cause instanceof Error ? cause.message : '重做布局失败。');
    }
  };

  const [structureMode, setStructureMode] = useState(false);
  const structureModeValue = useMemo(() => ({ active: structureMode, setActive: setStructureMode }), [structureMode]);
  const nodeTypes = useMemo(() => ({ mindmap: MindMapNode }), []);
  const treeRelationIds = new Set(treeRelations.map((relation) => relation.id));
  const nonTree = relations.filter((relation) => !treeRelationIds.has(relation.id));
  return {
    entities,
    nonTree,
    layoutDirty,
    previewAutomaticLayout,
    taskProgress,
    layoutTask,
    undoEntries,
    undoMindmap,
    redoEntries,
    redoMindmap,
    structureMode,
    setStructureMode,
    root,
    projectId,
    createNode,
    layoutPreview,
    applyAutomaticLayout,
    setLayoutPreview,
    layoutError,
    persistMindmapDraft,
    structureModeValue,
    nodes,
    edges,
    nodeTypes,
    smallScreen,
    onNodesChange,
    onEdgesChange,
    relations,
    repository,
    refreshHistory,
    store,
    setLayoutError,
    onNodeDragStart,
    onNodeDragStop,
    createTreeRelation,
    onEntitySelect,
    state,
  };
}
