import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  ReactFlow,
  type Edge,
  type ReactFlowProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { children, descendants, type Command } from './domain';
import { TopicNode, type TopicFlowNode } from './TopicNode';
import { LayoutClient } from './layoutClient';
import type { Position } from './layout';
import { measureTopics } from './measure';
import type { MindmapSession, MindmapWorkspace } from './workspace';
const nodeTypes = { topic: TopicNode };
const colors = ['#639bb7', '#b9905d', '#7b9e78', '#a48db7', '#b27c86', '#5d9e9c'];
export interface CanvasControls {
  fit(): void;
  center(): void;
  zoom(delta: number): void;
  positions: Position[];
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
  const d = s.document,
    canvasRef = useRef<HTMLDivElement>(null),
    [client] = useState(() => new LayoutClient()),
    [positions, setPositions] = useState<Position[]>([]),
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
    const bounds = canvasRef.current?.getBoundingClientRect();
    const target = pendingReveal.current ? positionById.get(pendingReveal.current) : undefined;
    if (!flow || !bounds?.width || !bounds.height || !target || s.view.outline) return;
    pendingReveal.current = undefined;
    const start = flow.flowToScreenPosition({ x: target.x, y: target.y });
    const end = flow.flowToScreenPosition({ x: target.x + target.width, y: target.y + target.height });
    if (
      start.x < bounds.left + 20 ||
      end.x > bounds.right - 20 ||
      start.y < bounds.top + 20 ||
      end.y > bounds.bottom - 48
    ) {
      void flow.setCenter(target.x + target.width / 2, target.y + target.height / 2, {
        zoom: flow.getZoom(),
        duration: 0,
      });
    }
  }, [flow, positionById, revealId, s.edit?.topicId, s.view.outline]);
  const branchColors = useMemo(() => {
    const byId = new Map(d.topics.map((t) => [t.id, t])),
      branches = children(d, d.rootId),
      palette = new Map(branches.map((t, i) => [t.id, colors[i % colors.length]!]));
    return new Map(
      d.topics.map((t) => {
        let current = t;
        while (current.parentId && current.parentId !== d.rootId) current = byId.get(current.parentId)!;
        return [t.id, d.palette === 'neutral' ? '#82939b' : (palette.get(current.id) ?? '#639bb7')];
      }),
    );
  }, [d]);
  const nodes = useMemo<TopicFlowNode[]>(() => {
    const topics = new Map(d.topics.map((t) => [t.id, t]));
    return positions.flatMap((p) => {
      const topic = topics.get(p.id);
      return topic
        ? [
            {
              id: p.id,
              type: 'topic' as const,
              position: preview.get(p.id) ?? { x: p.x, y: p.y },
              width: p.width,
              height: p.height,
              style: { width: p.width, height: p.height },
              selected: s.view.selection.includes(p.id),
              draggable: !topic.locked && !s.deletedAt && !s.composing,
              data: {
                topic,
                descendantCount: p.descendants,
                side: p.side,
                branchColor: branchColors.get(p.id)!,
                edit: !s.view.outline && s.edit?.topicId === p.id ? s.edit.text : null,
                workspace,
                drop: drop?.targetId === p.id,
              },
            },
          ]
        : [];
    });
  }, [
    positions,
    d.topics,
    preview,
    s.view.selection,
    s.view.outline,
    s.edit,
    s.deletedAt,
    s.composing,
    branchColors,
    workspace,
    drop,
  ]);
  const edges = useMemo<Edge[]>(() => {
    const visible = new Set(positions.map((p) => p.id));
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
          style: { stroke: branchColors.get(t.id), strokeWidth: 2, opacity: 0.8 },
        })),
      ...d.relationships
        .filter((r) => visible.has(r.sourceId) && visible.has(r.targetId))
        .map((r) => ({
          id: r.id,
          source: r.sourceId,
          sourceHandle: r.sourceId === d.rootId ? (positionById.get(r.targetId)?.side ?? 'right') : 'out',
          target: r.targetId,
          type: 'default',
          label: r.label,
          selected: selected === r.id,
          interactionWidth: 24,
          style: {
            stroke: r.color,
            strokeWidth: selected === r.id ? 3 : 1.6,
            strokeDasharray: r.line === 'dashed' ? '6 5' : undefined,
          },
          labelStyle: { fill: 'var(--text)', fontSize: 12 },
          labelBgStyle: { fill: 'var(--panel)' },
          ...(r.direction !== 'none' ? { markerEnd: { type: MarkerType.ArrowClosed, color: r.color } } : {}),
          ...(r.direction === 'both' ? { markerStart: { type: MarkerType.ArrowClosed, color: r.color } } : {}),
        })),
    ];
  }, [d.topics, d.relationships, d.rootId, positions, positionById, s.relationId, branchColors]);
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
      positions,
    });
    return () => controls(null);
  }, [flow, positions, positionById, d.rootId, controls]);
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
      const parentId = before || after ? topic.parentId : topic.id,
        group = children(d, parentId).filter((t) => !ids.includes(t.id));
      const index = before || after ? group.findIndex((t) => t.id === topic.id) + (after ? 1 : 0) : group.length;
      const command: Command = {
        type: 'move',
        ids,
        parentId,
        index,
        ...(topic.id === d.rootId ? { side: point.x < target.x + target.width / 2 ? 'left' : 'right' } : {}),
      };
      setDrop({
        targetId: topic.id,
        command,
        label: `${before ? '放在前面' : after ? '放在后面' : '移为子主题'} · ${topic.text || '空主题'}${topic.id === d.rootId ? (point.x < target.x + target.width / 2 ? ' · 左分支' : ' · 右分支') : ''}`,
      });
    },
    [d, flow, s.view.selection, positions],
  );
  const hiddenRelations = d.relationships.filter(
    (r) => !positionById.has(r.sourceId) || !positionById.has(r.targetId),
  ).length;
  return (
    <div
      ref={canvasRef}
      className="map-canvas"
      data-map-keys
      tabIndex={0}
      aria-label="导图画布，空格拖动平移，拖动空白框选"
    >
      <ReactFlow<TopicFlowNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onInit={setFlow}
        defaultViewport={s.view.viewport}
        minZoom={0.05}
        maxZoom={3}
        onlyRenderVisibleElements
        deleteKeyCode={null}
        disableKeyboardA11y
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
        onNodeDoubleClick={(_, n) => workspace.beginEdit(n.id)}
        onNodesChange={(changes) => {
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
          if (!e.id.startsWith('tree-')) workspace.select([], e.id);
        }}
        onPaneClick={() => {
          if (!relationshipSource) workspace.select([]);
          canvasRef.current?.focus({ preventScroll: true });
        }}
        onNodeContextMenu={(e, n) => {
          e.preventDefault();
          if (!s.view.selection.includes(n.id)) workspace.select([n.id]);
          context(e.clientX, e.clientY);
        }}
        onMoveEnd={(_, viewport) => workspace.view({ viewport })}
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
        proOptions={{ hideAttribution: true }}
      >
        {d.background === 'dots' && (
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border)" />
        )}
      </ReactFlow>
      <div className="map-canvas-hint" role="status">
        {drop ? drop.label : d.layout === 'free' ? '自由布局 · 拖动移动位置' : '结构拖动 · 上/下沿排序，中部换父'}
        {hiddenRelations > 0 && ` · ${hiddenRelations} 条关系的端点已折叠，展开后显示`}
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
