import { useStore } from 'zustand';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactFlowInstance } from '@xyflow/react';
import { EMPTY_SEARCH_FOLDS } from './search';
import { LayoutClient } from './layoutClient';
import { measureTopics } from './measure';
import { revealViewport } from './keyboard';
import type { Command } from './domain';
import type { Position } from './layout';
import type { MindmapSession, MindmapWorkspace } from './workspace';
import type { TopicFlowNode } from './TopicNode';

export function useCanvasLayout(workspace: MindmapWorkspace, s: MindmapSession, onLayout: (value: string) => void) {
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
  return {
    d,
    searchId,
    canvasRef,
    positions,
    flow,
    setFlow,
    preview,
    setPreview,
    drop,
    setDrop,
    layoutBusy,
    layoutError,
    setRetry,
    positionById,
    client,
    setLayoutBusy,
    setLayoutError,
  };
}
