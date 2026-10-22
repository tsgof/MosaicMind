import type { MindmapDocument, Topic } from './domain';
export interface Measurement {
  id: string;
  width: number;
  height: number;
}
export interface LayoutTopic extends Measurement {
  parentId: string | null;
  order: number;
  side: Topic['side'];
  x: number;
  y: number;
  locked: boolean;
  collapsed: boolean;
}
export interface LayoutInput {
  mapId: string;
  sessionId: string;
  localVersion: number;
  requestId: number;
  measurementVersion: number;
  layout: MindmapDocument['layout'];
  gap: number;
  topics: LayoutTopic[];
}
export interface Position extends Measurement {
  x: number;
  y: number;
  side: 'left' | 'right';
  descendants: number;
}
export interface LayoutResult {
  mapId: string;
  sessionId: string;
  localVersion: number;
  requestId: number;
  measurementVersion: number;
  positions: Position[];
  elapsed: number;
}
export function computeLayout(input: LayoutInput): LayoutResult {
  const start = performance.now(),
    byId = new Map(input.topics.map((t) => [t.id, t])),
    groups = new Map<string | null, LayoutTopic[]>();
  for (const t of input.topics) {
    const group = groups.get(t.parentId) ?? [];
    group.push(t);
    groups.set(t.parentId, group);
  }
  for (const group of groups.values()) group.sort((a, b) => a.order - b.order);
  const spans = new Map<string, number>(),
    counts = new Map<string, number>();
  const ordered: LayoutTopic[] = [],
    queue = [...(groups.get(null) ?? [])];
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i]!;
    ordered.push(t);
    queue.push(...(groups.get(t.id) ?? []));
  }
  for (const t of [...ordered].reverse()) {
    const cs = groups.get(t.id) ?? [];
    counts.set(
      t.id,
      cs.reduce((n, c) => n + 1 + (counts.get(c.id) ?? 0), 0),
    );
    spans.set(
      t.id,
      t.collapsed
        ? t.height
        : Math.max(
            t.height,
            cs.reduce((n, c) => n + (spans.get(c.id) ?? c.height), 0) + Math.max(0, cs.length - 1) * input.gap,
          ),
    );
  }
  const lockedTopics = input.topics.filter((t) => t.locked);
  type Box = { id: string; x: number; y: number; width: number; height: number };
  const occupied = new Map<string, Box[]>();
  const cells = (box: Box) => {
    const keys: string[] = [];
    for (let x = Math.floor((box.x - 12) / 256); x <= Math.floor((box.x + box.width + 12) / 256); x++)
      for (let y = Math.floor((box.y - 12) / 256); y <= Math.floor((box.y + box.height + 12) / 256); y++)
        keys.push(`${x}:${y}`);
    return keys;
  };
  const occupy = (box: Box) => {
    for (const key of cells(box)) {
      const bucket = occupied.get(key) ?? [];
      bucket.push(box);
      occupied.set(key, bucket);
    }
  };
  if (input.layout !== 'free') for (const topic of lockedTopics) occupy(topic);
  const positions: Position[] = [],
    pending: { t: LayoutTopic; x: number; y: number; side: 'left' | 'right' }[] = [];
  for (const root of groups.get(null) ?? []) pending.push({ t: root, x: root.x, y: root.y, side: 'right' });
  for (let i = 0; i < pending.length; i++) {
    const entry = pending[i]!,
      { t, side } = entry;
    const x = input.layout === 'free' || t.locked ? t.x : entry.x;
    let y = input.layout === 'free' || t.locked ? t.y : entry.y;
    if (input.layout !== 'free' && !t.locked) {
      // Both fixed obstacles and displaced automatic nodes participate in avoidance.
      for (;;) {
        let next = y;
        for (const key of cells({ ...t, x, y }))
          for (const box of occupied.get(key) ?? [])
            if (
              box.id !== t.id &&
              x < box.x + box.width + 12 &&
              x + t.width + 12 > box.x &&
              y < box.y + box.height + 12 &&
              y + t.height + 12 > box.y
            )
              next = Math.max(next, box.y + box.height + 12);
        if (next === y) break;
        y = next;
      }
      occupy({ id: t.id, x, y, width: t.width, height: t.height });
    }
    positions.push({ id: t.id, x, y, width: t.width, height: t.height, side, descendants: counts.get(t.id) ?? 0 });
    if (t.collapsed) continue;
    const cs = groups.get(t.id) ?? [],
      left: LayoutTopic[] = [],
      right: LayoutTopic[] = [];
    cs.forEach((child, n) => {
      const direction =
        !t.parentId && t.order === 0 && input.layout === 'bilateral'
          ? child.side === 'auto'
            ? n % 2 === 0
              ? 'right'
              : 'left'
            : child.side
          : side;
      (direction === 'left' ? left : right).push(child);
    });
    for (const [branch, direction] of [
      [left, 'left'],
      [right, 'right'],
    ] as const) {
      let top =
        y +
        t.height / 2 -
        (branch.reduce((n, c) => n + (spans.get(c.id) ?? c.height), 0) + Math.max(0, branch.length - 1) * input.gap) /
          2;
      for (const c of branch) {
        const span = spans.get(c.id) ?? c.height;
        pending.push({
          t: byId.get(c.id)!,
          x: direction === 'left' ? x - c.width - 90 : x + t.width + 90,
          y: top + span / 2 - c.height / 2,
          side: direction,
        });
        top += span + input.gap;
      }
    }
  }
  return {
    mapId: input.mapId,
    sessionId: input.sessionId,
    localVersion: input.localVersion,
    requestId: input.requestId,
    measurementVersion: input.measurementVersion,
    positions,
    elapsed: performance.now() - start,
  };
}
