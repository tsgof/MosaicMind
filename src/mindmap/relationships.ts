import type { MindmapDocument, Relationship } from './domain';
export interface Point {
  x: number;
  y: number;
}
export interface RelationBox extends Point {
  width: number;
  height: number;
  shape?: string | undefined;
}
/** End-relative routing: curve bend is a signed normal offset; elbow bend shifts its midpoint X lane. */
export function relationGeometry(r: Relationship, a: RelationBox, b: RelationBox) {
  const ac = { x: a.x + a.width / 2, y: a.y + a.height / 2 },
    bc = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const dx = bc.x - ac.x,
    dy = bc.y - ac.y,
    length = Math.hypot(dx, dy) || 1;
  const kind = r.routing?.kind ?? 'straight',
    bend = r.routing?.bend ?? 0;
  const control = { x: (ac.x + bc.x) / 2 - (dy / length) * bend, y: (ac.y + bc.y) / 2 + (dx / length) * bend };
  const anchor = (box: RelationBox, from: Point, toward: Point) => {
    const x = toward.x - from.x,
      y = toward.y - from.y;
    const nx = x / (box.width / 2),
      ny = y / (box.height / 2);
    const scale =
      box.shape === 'ellipse' || box.shape === 'pill'
        ? 1 / (Math.hypot(nx, ny) || 1)
        : box.shape === 'diamond'
          ? 1 / (Math.abs(nx) + Math.abs(ny) || 1)
          : 1 / (Math.max(Math.abs(nx), Math.abs(ny)) || 1);
    return { x: from.x + x * scale, y: from.y + y * scale };
  };
  const start = anchor(a, ac, kind === 'curve' ? control : bc),
    end = anchor(b, bc, kind === 'curve' ? control : ac);
  if (kind === 'curve')
    return {
      path: `M${start.x},${start.y} Q${control.x},${control.y} ${end.x},${end.y}`,
      label: { x: (start.x + 2 * control.x + end.x) / 4, y: (start.y + 2 * control.y + end.y) / 4 },
      bounds: [start, control, end],
    };
  if (kind === 'elbow') {
    const lane = (ac.x + bc.x) / 2 + bend;
    const p = { x: lane, y: start.y },
      q = { x: lane, y: end.y };
    return {
      path: `M${start.x},${start.y} L${p.x},${p.y} L${q.x},${q.y} L${end.x},${end.y}`,
      label: { x: lane, y: (start.y + end.y) / 2 },
      bounds: [start, p, q, end],
    };
  }
  return {
    path: `M${start.x},${start.y} L${end.x},${end.y}`,
    label: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
    bounds: [start, end],
  };
}
export function endpointError(d: MindmapDocument, r: Relationship): string | null {
  const a = d.topics.find((t) => t.id === r.sourceId),
    b = d.topics.find((t) => t.id === r.targetId);
  if (!a || !b || r.mapId !== d.id) return '关系端点已不存在或不属于当前导图。';
  if (a.id === b.id) return '不能连接到自身。';
  if (a.parentId === b.id || b.parentId === a.id) return '父子连接由主题树派生，不能重复添加关系。';
  return null;
}
export function relationVisibility(d: MindmapDocument, folds: Record<string, boolean> = {}) {
  const byId = new Map(d.topics.map((t) => [t.id, t]));
  const owners = new Map<string, string>();
  const visible = new Set<string>();
  for (const t of d.topics) {
    let parent = t.parentId,
      owner: string | null = null;
    while (parent) {
      const p = byId.get(parent)!;
      if (folds[p.id] ?? p.collapsed) owner = p.id;
      parent = p.parentId;
    }
    if (owner) owners.set(t.id, owner);
    else visible.add(t.id);
  }
  const counts = new Map<string, { total: number; internal: number }>();
  const hidden = d.relationships.filter((r) => owners.has(r.sourceId) || owners.has(r.targetId));
  for (const r of hidden) {
    const source = owners.get(r.sourceId),
      target = owners.get(r.targetId);
    const internal = (source ?? r.sourceId) === (target ?? r.targetId);
    for (const owner of new Set([source, target].filter((x): x is string => !!x))) {
      const count = counts.get(owner) ?? { total: 0, internal: 0 };
      count.total++;
      if (internal) count.internal++;
      counts.set(owner, count);
    }
  }
  return { visible, hidden, counts };
}
export function relatedDirection(r: Relationship, selected: ReadonlySet<string>) {
  if (r.direction === 'none') return '无向';
  if (r.direction === 'both') return '双向';
  if (selected.has(r.sourceId) && selected.has(r.targetId)) return '选区内部有向';
  return selected.has(r.sourceId) ? '出向' : '入向';
}
