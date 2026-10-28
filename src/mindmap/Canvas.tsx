import { EMPTY_SEARCH_FOLDS } from './search';
import { useStore } from 'zustand';
import { RelationEdge } from './RelationEdge';
import { relationGeometry, relationVisibility } from './relationships';
import { styleResolver } from './styles';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  Position as HandlePosition,
  ReactFlow,
  type Edge,
  type ReactFlowProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { descendants, previewMove, type Command } from './domain';
import { TopicNode, type TopicFlowNode } from './TopicNode';
import { LayoutClient } from './layoutClient';
import type { Position } from './layout';
import { revealViewport } from './keyboard';
import { measureTopics } from './measure';
import type { MindmapSession, MindmapWorkspace } from './workspace';
const nodeTypes = { topic: TopicNode };
const edgeTypes = { relationship: RelationEdge };
export interface CanvasControls {
  fit(): void;
  center(): void;
  zoom(delta: number): void;
  positions: Position[];
  mapId: string;
}
export function Canvas({
  workspace,
  session: s,
  relationshipSource,
  onTopic,
  context,
  controls,
  onLayout,
}: {
  workspace: MindmapWorkspace;
  session: MindmapSession;
  relationshipSource: string | null;
  onTopic(id: string, multiple: boolean): void;
  context(x: number, y: number): void;
  controls(value: CanvasControls | null): void;
  onLayout(value: string): void;
}) {
  const search = useStore(workspace.search.store);
  const searchActive = search.open && search.sessionId === s.sessionId;
  const searchFolds = searchActive ? search.folds : EMPTY_SEARCH_FOLDS;
  const searchId = searchActive && search.active >= 0 ? search.ids[search.active] : undefined;
  const d = useMemo(
    () => ({
      ...s.document,
      topics: s.document.topics.map((t) => ({
        ...t,
        collapsed: searchFolds[t.id] ?? s.navigationCollapsed[t.id] ?? t.collapsed,
      })),
    }),
    [s.document, s.navigationCollapsed, searchFolds],
  );
  const canvasRef = useRef<HTMLDivElement>(null),
    [client] = useState(() => new LayoutClient()),
    [positions, setPositions] = useState<Position[]>([]),
    [layoutDocument, setLayoutDocument] = useState<typeof d | null>(null),
    [flow, setFlow] = useState<ReactFlowInstance<TopicFlowNode> | null>(null),
    [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState<Map<string, { x: number; y: number }>>(new Map()),
    [drop, setDrop] = useState<{ targetId: string; command: Command; label: string } | null>(null),
    [layoutBusy, setLayoutBusy] = useState(false),
    [layoutError, setLayoutError] = useState('');
  useEffect(() => () => client.cancel(), [client]);
  useEffect(() => {
    let alive = true;
    const start = performance.now();
    setLayoutBusy(true);
    setLayoutError('');
    const measurementVersion = s.version;
    const measured = measureTopics(d);
    workspace.measurements.set(d.id, measured);
    void client
      .request({
        mapId: d.id,
        sessionId: s.sessionId,
        localVersion: s.version,
        measurementVersion,
        layout: d.layout,
        gap: d.gap,
        topics: measured,
      })
      .then((result) => {
        const current = workspace.get(d.id);
        if (
          alive &&
          result &&
          current?.sessionId === result.sessionId &&
          current.version === result.localVersion &&
          result.measurementVersion === measurementVersion
        ) {
          setPositions(result.positions);
          setLayoutDocument(d);
          setLayoutBusy(false);
          onLayout(`${Math.round(performance.now() - start)}ms（Worker ${result.elapsed.toFixed(1)}ms）`);
        }
      })
      .catch((e) => {
        if (alive) {
          setLayoutBusy(false);
          setLayoutError(e instanceof Error ? e.message : '布局失败');
        }
      });
    return () => {
      alive = false;
    };
  }, [client, d, s.sessionId, s.version, retry, workspace, onLayout]);
  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const revealId = s.edit?.topicId ?? (s.view.selection.length === 1 ? s.view.selection[0] : undefined);
  const previousReveal = useRef(revealId),
    previousEdit = useRef(s.edit?.topicId);
  const pendingReveal = useRef(s.edit?.topicId);
  useEffect(() => {
    if (previousReveal.current !== revealId || previousEdit.current !== s.edit?.topicId)
      pendingReveal.current = revealId;
    previousReveal.current = revealId;
    previousEdit.current = s.edit?.topicId;
    if (searchActive) {
      pendingReveal.current = undefined;
      return;
    }
    const bounds = canvasRef.current?.getBoundingClientRect();
    const target = pendingReveal.current ? positionById.get(pendingReveal.current) : undefined;
    if (
      !flow ||
      !bounds?.width ||
      !bounds.height ||
      !target ||
      s.view.outline ||
      layoutBusy ||
      layoutDocument !== d ||
      searchActive
    )
      return;
    pendingReveal.current = undefined;
    const viewport = flow.getViewport();
    const next = revealViewport(viewport, target, bounds.width, bounds.height - 28);
    if (next.x !== viewport.x || next.y !== viewport.y) void flow.setViewport(next, { duration: 0 });
  }, [flow, positionById, revealId, s.edit?.topicId, s.view.outline, layoutBusy, layoutDocument, d, searchActive]);
  const searchOrigin = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const revealedSearch = useRef('');
  useEffect(() => {
    if (!flow) return;
    if (searchActive && !searchOrigin.current) searchOrigin.current = flow.getViewport();
    if (!searchActive && searchOrigin.current) {
      const original = searchOrigin.current;
      searchOrigin.current = null;
      revealedSearch.current = '';
      void flow.setViewport(original, { duration: 0 });
      return;
    }
    const token = `${search.requestId}:${search.active}`;
    if (!searchId || token === revealedSearch.current || layoutBusy || layoutDocument !== d || s.view.outline) return;
    const target = positionById.get(searchId),
      bounds = canvasRef.current?.getBoundingClientRect();
    if (!target || !bounds?.width || !bounds.height) return;
    revealedSearch.current = token;
    void flow.setViewport(revealViewport(flow.getViewport(), target, bounds.width, bounds.height - 28), {
      duration: 0,
    });
  }, [
    searchActive,
    searchId,
    search.requestId,
    search.active,
    flow,
    layoutBusy,
    layoutDocument,
    d,
    positionById,
    s.view.outline,
  ]);
  const lastRelationReveal = useRef<string | null>(null);
  useEffect(() => {
    const request = s.relationReveal;
    if (
      searchActive ||
      !request ||
      request.token === lastRelationReveal.current ||
      layoutBusy ||
      layoutDocument !== d ||
      !flow
    )
      return;
    const r = d.relationships.find((r) => r.id === request.id);
    const a = r && positionById.get(r.sourceId),
      b = r && positionById.get(r.targetId);
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!a || !b || !bounds?.width || !bounds.height) return;
    const x = Math.min(a.x, b.x),
      y = Math.min(a.y, b.y);
    const target = {
      ...a,
      x,
      y,
      width: Math.max(a.x + a.width, b.x + b.width) - x,
      height: Math.max(a.y + a.height, b.y + b.height) - y,
    };
    lastRelationReveal.current = request.token;
    void flow.fitBounds(target, { padding: 0.2, duration: 0 });
  }, [s.relationReveal, d, positionById, flow, layoutBusy, layoutDocument, searchActive]);
  const styles = useMemo(() => styleResolver(d), [d]);
  const topicById = useMemo(() => new Map(d.topics.map((t) => [t.id, t])), [d.topics]);
  const branchColors = useMemo(() => new Map(d.topics.map((t) => [t.id, styles.branchColor(t)])), [d, styles]);
  const visibility = useMemo(() => relationVisibility(d), [d]);
  const endpointPreview = workspace.endpointPreview();
  const displayRelationships = useMemo(
    () =>
      d.relationships.map((r) =>
        r.id === s.endpointEdit?.relationId && endpointPreview && !endpointPreview.error
          ? endpointPreview.relationship
          : r,
      ),
    [d.relationships, s.endpointEdit, endpointPreview],
  );
  const activeRelation = displayRelationships.find((r) => r.id === s.relationId);
  // Static geometry/style data stays referentially stable during text input and selection.
  // React Flow can then update the edited node without notifying every node subscriber.
  const baseNodes = useMemo<TopicFlowNode[]>(
    () =>
      positions.flatMap((p) => {
        const topic = visibility.visible.has(p.id) ? topicById.get(p.id) : undefined;
        return topic
          ? [
              {
                id: p.id,
                type: 'topic' as const,
                position: { x: p.x, y: p.y },
                width: p.width,
                height: p.height,
                // Geometry is already measured by the layout pipeline. Without handles,
                // React Flow force-mounts every offscreen node to discover its endpoints.
                measured: { width: p.width, height: p.height },
                handles: [
                  {
                    type: 'target',
                    position: p.side === 'left' ? HandlePosition.Right : HandlePosition.Left,
                    x: p.side === 'left' ? p.width : 0,
                    y: p.height / 2,
                    width: 0,
                    height: 0,
                  },
                  ...(topic.role === 'main'
                    ? [
                        {
                          id: 'left',
                          type: 'source' as const,
                          position: HandlePosition.Left,
                          x: 0,
                          y: p.height / 2,
                          width: 0,
                          height: 0,
                        },
                        {
                          id: 'right',
                          type: 'source' as const,
                          position: HandlePosition.Right,
                          x: p.width,
                          y: p.height / 2,
                          width: 0,
                          height: 0,
                        },
                      ]
                    : [
                        {
                          id: 'out',
                          type: 'source' as const,
                          position: p.side === 'left' ? HandlePosition.Left : HandlePosition.Right,
                          x: p.side === 'left' ? 0 : p.width,
                          y: p.height / 2,
                          width: 0,
                          height: 0,
                        },
                      ]),
                ],
                style: { width: p.width, height: p.height },
                selected: false,
                draggable: !topic.locked,
                ariaLabel: topic.text || '空主题',
                data: {
                  topic: { ...topic, style: styles.resolve(topic) },
                  descendantCount: p.descendants,
                  side: p.side,
                  branchColor: branchColors.get(p.id)!,
                  edit: null,
                  workspace,
                  drop: false,
                  relationEndpoint: false,
                  endpointCandidate: false,
                  hiddenRelations: visibility.counts.get(p.id),
                },
              },
            ]
          : [];
      }),
    [positions, visibility, topicById, styles, branchColors, workspace],
  );
  const nodeCache = useMemo(() => new Map(baseNodes.map((node) => [node.id, node])), [baseNodes]);
  const nodes = useMemo<TopicFlowNode[]>(() => {
    const selected = new Set(s.view.selection);
    return baseNodes.map((base) => {
      const id = base.id,
        position = preview.get(id) ?? base.position,
        edit = !s.view.outline && s.edit?.topicId === id ? s.edit.text : null,
        draggable = base.draggable === true && !s.deletedAt && !s.composing && !s.endpointEdit,
        isSelected = selected.has(id),
        isDrop = drop?.targetId === id,
        relationEndpoint = activeRelation?.sourceId === id || activeRelation?.targetId === id,
        endpointCandidate = s.endpointEdit?.candidateId === id;
      const previous = nodeCache.get(id);
      if (
        previous &&
        previous.position === position &&
        previous.draggable === draggable &&
        previous.selected === isSelected &&
        previous.data.edit === edit &&
        previous.data.drop === isDrop &&
        previous.data.relationEndpoint === relationEndpoint &&
        previous.data.endpointCandidate === endpointCandidate &&
        previous.data.searchActive === (searchId === id)
      )
        return previous;
      const node = {
        ...base,
        position,
        draggable,
        selected: isSelected,
        data: { ...base.data, edit, drop: isDrop, relationEndpoint, endpointCandidate, searchActive: searchId === id },
      };
      nodeCache.set(id, node);
      return node;
    });
  }, [
    baseNodes,
    nodeCache,
    preview,
    s.view.selection,
    s.view.outline,
    s.edit,
    s.deletedAt,
    s.composing,
    s.endpointEdit,
    drop,
    activeRelation,
    searchId,
  ]);
  const edges = useMemo<Edge[]>(() => {
    const visible = new Set(positions.filter((p) => visibility.visible.has(p.id)).map((p) => p.id));
    const selected = s.relationId;
    return [
      ...d.topics
        .filter((t) => t.parentId && visible.has(t.id) && visible.has(t.parentId))
        .map((t) => ({
          id: `tree-${t.id}`,
          source: t.parentId!,
          sourceHandle: t.parentId === d.rootId ? (positionById.get(t.id)?.side ?? 'right') : 'out',
          target: t.id,
          type: 'default',
          selectable: false,
          focusable: false,
          domAttributes: { 'aria-hidden': true },
          style: { stroke: branchColors.get(t.id), strokeWidth: 2, opacity: 0.8 },
        })),
      ...displayRelationships
        .filter((r) => visible.has(r.sourceId) && visible.has(r.targetId))
        .map((r) => ({
          id: r.id,
          source: r.sourceId,
          sourceHandle: r.sourceId === d.rootId ? (positionById.get(r.targetId)?.side ?? 'right') : 'out',
          target: r.targetId,
          type: 'relationship',
          ariaLabel: `关系：${(topicById.get(r.sourceId)?.text || '空主题').slice(0, 80)}${r.direction === 'none' ? '，无向连接，' : r.direction === 'both' ? '，双向连接，' : '，指向，'}${(topicById.get(r.targetId)?.text || '空主题').slice(0, 80)}${r.label ? `，${r.label.slice(0, 200)}` : ''}`,
          data: {
            geometry: relationGeometry(
              r,
              {
                ...positionById.get(r.sourceId)!,
                ...preview.get(r.sourceId),
                shape: styles.resolve(topicById.get(r.sourceId)!).shape,
              },
              {
                ...positionById.get(r.targetId)!,
                ...preview.get(r.targetId),
                shape: styles.resolve(topicById.get(r.targetId)!).shape,
              },
            ),
          },
          label: r.label,
          selected: selected === r.id,
          interactionWidth: 24,
          style: {
            stroke: r.color,
            strokeWidth: selected === r.id ? 3 : 1.6,
            strokeDasharray: r.line === 'dashed' ? '6 5' : undefined,
          },
          labelStyle: { fill: styles.environment.text, fontSize: 12 },
          labelBgStyle: { fill: styles.environment.background },
          ...(r.direction !== 'none' ? { markerEnd: { type: MarkerType.ArrowClosed, color: r.color } } : {}),
          ...(r.direction === 'both' ? { markerStart: { type: MarkerType.ArrowClosed, color: r.color } } : {}),
        })),
    ];
  }, [
    d.topics,
    d.rootId,
    positions,
    positionById,
    s.relationId,
    branchColors,
    styles,
    displayRelationships,
    visibility,
    topicById,
    preview,
  ]);
  useEffect(() => {
    if (!flow) return;
    controls({
      fit: () => {
        const all = positions.map((p) => ({ id: p.id }));
        void flow.fitView({ nodes: all, includeHiddenNodes: true, padding: 0.18, duration: 0 });
      },
      center: () => {
        const root = positionById.get(d.rootId);
        if (root) void flow.setCenter(root.x + root.width / 2, root.y + root.height / 2, { zoom: 1, duration: 0 });
      },
      zoom: (delta) => {
        void flow.zoomTo(Math.max(0.05, Math.min(3, flow.getZoom() + delta)), { duration: 0 });
      },
      positions: layoutBusy ? [] : positions,
      mapId: d.id,
    });
    return () => controls(null);
  }, [flow, positions, positionById, d.rootId, d.id, controls, layoutBusy]);
  const onDrag: NonNullable<ReactFlowProps<TopicFlowNode>['onNodeDrag']> = useCallback(
    (event, node, moving) => {
      const changed = moving.length ? moving : [node];
      setPreview(new Map(changed.map((n) => [n.id, n.position])));
      if (d.layout === 'free' || !flow) {
        setDrop(null);
        return;
      }
      const pointer = 'touches' in event ? event.touches[0] : event;
      if (!pointer) return;
      const ids = s.view.selection.includes(node.id) ? s.view.selection : [node.id],
        excluded = descendants(d, ids),
        point = flow.screenToFlowPosition({ x: pointer.clientX, y: pointer.clientY });
      const target = positions
        .filter(
          (p) =>
            !excluded.has(p.id) &&
            point.x >= p.x - 28 &&
            point.x <= p.x + p.width + 28 &&
            point.y >= p.y - 20 &&
            point.y <= p.y + p.height + 20,
        )
        .sort((a, b) => Math.abs(a.y + a.height / 2 - point.y) - Math.abs(b.y + b.height / 2 - point.y))[0];
      if (!target) {
        setDrop(null);
        return;
      }
      const topic = d.topics.find((t) => t.id === target.id)!;
      const before = topic.role !== 'main' && point.y < target.y + target.height * 0.25,
        after = topic.role !== 'main' && point.y > target.y + target.height * 0.75;
      const command = previewMove(d, ids, topic.id, before ? 'before' : after ? 'after' : 'child');
      if (!command) {
        setDrop(null);
        return;
      }
      if (topic.id === d.rootId) command.side = point.x < target.x + target.width / 2 ? 'left' : 'right';
      setDrop({
        targetId: topic.id,
        command,
        label: `${before ? '放在前面' : after ? '放在后面' : '移为子主题'} · ${topic.text || '空主题'}${topic.id === d.rootId ? (point.x < target.x + target.width / 2 ? ' · 左分支' : ' · 右分支') : ''}`,
      });
    },
    [d, flow, s.view.selection, positions],
  );
  const hiddenRelations = visibility.hidden.length;
  return (
    <div
      ref={canvasRef}
      className="map-canvas"
      style={{ background: styles.environment.background }}
      data-map-keys
      tabIndex={0}
      role="group"
      aria-label="导图画布，空格拖动平移，拖动空白框选"
      aria-describedby={`map-canvas-help-${d.id}`}
    >
      {d.backgroundImage && (
        <div
          className="map-background-image"
          aria-hidden
          style={{
            backgroundImage: `url("${d.backgroundImage.data}")`,
            backgroundSize: d.backgroundImage.fit === 'tile' ? '512px 512px' : d.backgroundImage.fit,
            backgroundRepeat: d.backgroundImage.fit === 'tile' ? 'repeat' : 'no-repeat',
            opacity: d.backgroundImage.opacity / 100,
          }}
        />
      )}
      <ReactFlow<TopicFlowNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={setFlow}
        defaultViewport={s.view.viewport}
        minZoom={0.05}
        maxZoom={3}
        onlyRenderVisibleElements
        deleteKeyCode={null}
        disableKeyboardA11y
        nodesFocusable={false}
        edgesFocusable={false}
        selectionKeyCode={null}
        multiSelectionKeyCode={['Control', 'Meta', 'Shift']}
        selectionOnDrag
        panOnDrag={[1, 2]}
        panActivationKeyCode="Space"
        nodesConnectable={false}
        onNodeClick={(e, n) => {
          onTopic(n.id, e.ctrlKey || e.metaKey || e.shiftKey);
          if (!s.composing) canvasRef.current?.focus({ preventScroll: true });
        }}
        onNodeDoubleClick={(_, n) => {
          if (!s.endpointEdit) workspace.beginEdit(n.id);
        }}
        onNodesChange={(changes) => {
          if (workspace.endpointDraft()) return;
          const select = changes.filter((c) => c.type === 'select');
          if (select.length) {
            const ids = new Set(workspace.get()?.view.selection);
            for (const c of select)
              if (c.type === 'select') {
                if (c.selected) ids.add(c.id);
                else ids.delete(c.id);
              }
            workspace.select([...ids]);
          }
        }}
        onEdgeClick={(_, e) => {
          if (d.relationships.some((r) => r.id === e.id)) workspace.select([], e.id);
        }}
        onPaneClick={() => {
          if (s.endpointEdit) workspace.cancelEndpoint();
          else if (!relationshipSource) workspace.select([]);
          canvasRef.current?.focus({ preventScroll: true });
        }}
        onNodeContextMenu={(e, n) => {
          e.preventDefault();
          if (!s.view.selection.includes(n.id)) workspace.select([n.id]);
          context(e.clientX, e.clientY);
        }}
        onMoveEnd={(_, viewport) => {
          if (workspace.get()?.sessionId === s.sessionId && !workspace.search.store.getState().open)
            workspace.view({ viewport });
        }}
        onNodeDrag={onDrag}
        onNodeDragStart={(_, n) => {
          if (!s.view.selection.includes(n.id)) workspace.select([n.id]);
        }}
        onNodeDragStop={(_, node, moving) => {
          if (d.layout === 'free')
            workspace.command({
              type: 'positions',
              positions: (moving.length ? moving : [node]).map((n) => ({ id: n.id, ...n.position })),
            });
          else if (drop) workspace.command(drop.command);
          setDrop(null);
          setPreview(new Map());
        }}
        style={{ background: 'transparent' }}
        proOptions={{ hideAttribution: true }}
      >
        {d.background === 'dots' && (
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color={styles.environment.border} />
        )}
      </ReactFlow>
      <span className="sr-only" role="status" aria-atomic="true">
        {s.view.selection.length === 1
          ? `已选主题：${(topicById.get(s.view.selection[0]!)?.text || '空主题').slice(0, 200)}`
          : `已选 ${s.view.selection.length} 个主题`}
      </span>
      <div id={`map-canvas-help-${d.id}`} className="map-canvas-hint" role="status">
        {drop ? drop.label : d.layout === 'free' ? '自由布局 · 拖动移动位置' : '结构拖动 · 上/下沿排序，中部换父'}
        {hiddenRelations > 0 && (
          <button
            type="button"
            onClick={() => {
              workspace.select([]);
              workspace.view({ inspector: true });
            }}
          >
            查看 {hiddenRelations} 条隐藏关系
          </button>
        )}
      </div>
      {layoutBusy && (
        <div className="map-layout-state" role="status">
          正在计算布局…
          <button
            type="button"
            onClick={() => {
              client.cancel();
              setLayoutBusy(false);
              setLayoutError('布局已取消，保留上次视图。');
            }}
          >
            取消
          </button>
        </div>
      )}
      {layoutError && (
        <div className="map-layout-state" role="alert">
          {layoutError}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            重新布局
          </button>
        </div>
      )}
    </div>
  );
}
