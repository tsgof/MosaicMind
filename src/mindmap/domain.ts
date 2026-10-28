import { z } from 'zod';

export const LIMITS = { topics: 5000, relationships: 10000, depth: 128, bytes: 8 * 1024 * 1024 } as const;
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const styleSchema = z.strictObject({
  fontSize: z.number().int().min(10).max(48),
  color: color.nullable(),
  fill: color.nullable(),
  border: color.nullable(),
  width: z.number().int().min(100).max(600),
  bold: z.boolean(),
  shape: z.enum(['rectangle', 'rounded', 'ellipse', 'pill', 'diamond']).optional(),
});
export const topicSchema = z.strictObject({
  id,
  mapId: id,
  parentId: id.nullable(),
  role: z.enum(['main', 'topic', 'free']),
  order: z.number().int().min(0).max(5000),
  text: z.string().max(4096),
  note: z.string().max(65536),
  side: z.enum(['auto', 'left', 'right']),
  collapsed: z.boolean(),
  locked: z.boolean(),
  x: z.number().finite().min(-1e6).max(1e6),
  y: z.number().finite().min(-1e6).max(1e6),
  style: styleSchema,
  styleOverrides: styleSchema.partial().optional(),
  branchStyle: styleSchema.partial().optional(),
});
export const routingSchema = z.strictObject({
  kind: z.enum(['straight', 'curve', 'elbow']),
  bend: z.number().finite().min(-400).max(400),
});
export const relationshipSchema = z.strictObject({
  id,
  mapId: id,
  sourceId: id,
  targetId: id,
  label: z.string().max(4096),
  direction: z.enum(['none', 'forward', 'both']),
  line: z.enum(['solid', 'dashed']),
  routing: routingSchema.optional(),
  color,
});
export const documentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id,
  projectId: id.nullable(),
  title: z.string().min(1).max(200),
  rootId: id,
  layout: z.enum(['bilateral', 'right', 'free']),
  gap: z.number().int().min(16).max(160),
  theme: z.enum(['adaptive', 'paper', 'midnight']).optional(),
  palette: z.enum(['branches', 'neutral']),
  background: z.enum(['plain', 'dots']),
  backgroundImage: z
    .strictObject({
      data: z
        .string()
        .max(5_600_000)
        .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/),
      fit: z.enum(['cover', 'contain', 'tile']),
      opacity: z.number().int().min(0).max(100),
    })
    .nullable()
    .optional(),
  topics: z.array(topicSchema).min(1).max(LIMITS.topics),
  relationships: z.array(relationshipSchema).max(LIMITS.relationships),
});
export type MindmapDocument = z.infer<typeof documentSchema>;
export type Topic = z.infer<typeof topicSchema>;
export type Relationship = z.infer<typeof relationshipSchema>;
export type TopicStyle = Topic['style'];
export interface MapRecord {
  document: MindmapDocument;
  revision: number;
  deletedAt: string | null;
  updatedAt: string;
  createdAt: string;
}
export const uid = () => crypto.randomUUID();
export const defaultStyle = (): TopicStyle => ({
  fontSize: 16,
  color: null,
  fill: null,
  border: null,
  width: 180,
  bold: false,
});
export function newDocument(projectId: string | null): MindmapDocument {
  const mapId = uid(),
    rootId = uid();
  return {
    schemaVersion: 1,
    id: mapId,
    projectId,
    title: '未命名导图',
    rootId,
    layout: 'bilateral',
    gap: 32,
    theme: 'adaptive',
    palette: 'branches',
    background: 'dots',
    topics: [
      {
        id: rootId,
        mapId,
        parentId: null,
        role: 'main',
        order: 0,
        text: '中心主题',
        note: '',
        side: 'auto',
        collapsed: false,
        locked: false,
        x: 0,
        y: 0,
        style: { ...defaultStyle(), fontSize: 22, bold: true },
        styleOverrides: {},
      },
    ],
    relationships: [],
  };
}
export function validateDocument(raw: unknown): MindmapDocument {
  const d = documentSchema.parse(raw);
  if (new TextEncoder().encode(JSON.stringify(d)).length > LIMITS.bytes)
    throw Error('导图结构超过 8 MiB 上限，草稿保留。');
  const byId = new Map(d.topics.map((t) => [t.id, t]));
  if (
    byId.size !== d.topics.length ||
    d.topics.filter((t) => t.role === 'main').length !== 1 ||
    byId.get(d.rootId)?.role !== 'main'
  )
    throw Error('中心主题或主题 ID 无效。');
  const orders = new Map<string, number[]>();
  for (const t of d.topics) {
    if (t.mapId !== d.id || (t.role === 'topic' ? !t.parentId || !byId.has(t.parentId) : t.parentId !== null))
      throw Error('主题父级或所属导图无效。');
    const visited = new Set([t.id]);
    let parent = t.parentId;
    while (parent) {
      if (visited.has(parent) || visited.size > LIMITS.depth) throw Error('父链循环或深度超过 128。');
      visited.add(parent);
      parent = byId.get(parent)!.parentId;
    }
    const key = t.parentId ?? '__roots';
    orders.set(key, [...(orders.get(key) ?? []), t.order]);
  }
  for (const values of orders.values()) if (new Set(values).size !== values.length) throw Error('同级排序重复。');
  const relationIds = new Set<string>();
  for (const r of d.relationships) {
    if (
      relationIds.has(r.id) ||
      r.mapId !== d.id ||
      r.sourceId === r.targetId ||
      !byId.has(r.sourceId) ||
      !byId.has(r.targetId)
    )
      throw Error('关系端点或 ID 无效。');
    if (byId.get(r.sourceId)!.parentId === r.targetId || byId.get(r.targetId)!.parentId === r.sourceId)
      throw Error('父子连接由主题树派生，不能重复添加关系。');
    relationIds.add(r.id);
  }
  return d;
}
export function children(d: MindmapDocument, parentId: string | null): Topic[] {
  return d.topics.filter((t) => t.parentId === parentId).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
export function descendants(d: MindmapDocument, ids: readonly string[]): Set<string> {
  const result = new Set(ids),
    groups = new Map<string, string[]>();
  for (const t of d.topics)
    if (t.parentId) {
      const group = groups.get(t.parentId) ?? [];
      group.push(t.id);
      groups.set(t.parentId, group);
    }
  const queue = [...ids];
  for (let i = 0; i < queue.length; i++)
    for (const id of groups.get(queue[i]!) ?? [])
      if (!result.has(id)) {
        result.add(id);
        queue.push(id);
      }
  return result;
}
export function topSelection(d: MindmapDocument, ids: readonly string[]): string[] {
  const selected = new Set(ids),
    groups = new Map<string | null, Topic[]>();
  for (const t of d.topics) {
    const group = groups.get(t.parentId) ?? [];
    group.push(t);
    groups.set(t.parentId, group);
  }
  for (const group of groups.values()) group.sort((a, b) => a.order - b.order);
  const stack = [...(groups.get(null) ?? [])].reverse(),
    result: string[] = [];
  while (stack.length) {
    const topic = stack.pop()!;
    if (selected.has(topic.id)) result.push(topic.id);
    else stack.push(...[...(groups.get(topic.id) ?? [])].reverse());
  }
  return result;
}
export type Command =
  | { type: 'batch'; commands: Command[] }
  | { type: 'theme'; theme: NonNullable<MindmapDocument['theme']>; clearOverrides: boolean }
  | {
      type: 'format';
      ids: string[];
      style: Partial<TopicStyle>;
      scope: 'node' | 'branch';
      replace?: boolean;
      unset?: (keyof TopicStyle)[];
    }
  | { type: 'add'; id?: string; parentId: string | null; afterId?: string; position?: { x: number; y: number } }
  | {
      type: 'topics';
      ids: string[];
      patch: Partial<Pick<Topic, 'text' | 'note' | 'collapsed' | 'side' | 'locked' | 'x' | 'y'>>;
      style?: Partial<TopicStyle>;
    }
  | { type: 'move'; ids: string[]; parentId: string | null; index: number; side?: Topic['side'] }
  | { type: 'positions'; positions: { id: string; x: number; y: number }[] }
  | { type: 'lock'; ids: string[]; locked: boolean; positions: { id: string; x: number; y: number }[] }
  | { type: 'delete'; ids: string[]; promote: boolean }
  | {
      type: 'document';
      patch: Partial<Pick<MindmapDocument, 'title' | 'layout' | 'gap' | 'palette' | 'background' | 'backgroundImage'>>;
    }
  | { type: 'relationship'; relationship: Relationship }
  | { type: 'deleteRelationship'; id: string }
  | { type: 'paste'; branch: Branch; parentId: string };
export type MovePlacement = 'before' | 'child' | 'after';
/** Index is measured after removing the moving roots, matching the move command. */
export function previewMove(
  d: MindmapDocument,
  selected: string[],
  targetId: string,
  placement: MovePlacement,
): Extract<Command, { type: 'move' }> | null {
  const ids = topSelection(d, selected),
    target = d.topics.find((t) => t.id === targetId);
  if (!ids.length || ids.includes(d.rootId) || !target || descendants(d, ids).has(targetId)) return null;
  if (target.role === 'main' && placement !== 'child') return null;
  const parentId = placement === 'child' ? target.id : target.parentId;
  const group = children(d, parentId).filter((t) => !ids.includes(t.id));
  const index =
    placement === 'child' ? group.length : group.findIndex((t) => t.id === targetId) + (placement === 'after' ? 1 : 0);
  return { type: 'move', ids, parentId, index };
}
export interface Branch {
  topics: Topic[];
  relationships: Relationship[];
  roots: string[];
  omittedRelationships: number;
}
export function copyBranch(d: MindmapDocument, ids: string[]): Branch {
  const roots = topSelection(d, ids),
    included = descendants(d, roots);
  const relationships = d.relationships.filter((r) => included.has(r.sourceId) && included.has(r.targetId));
  return structuredClone({
    topics: d.topics.filter((t) => included.has(t.id)),
    relationships,
    roots,
    omittedRelationships: d.relationships.filter((r) => included.has(r.sourceId) !== included.has(r.targetId)).length,
  });
}
function normalize(d: MindmapDocument) {
  const groups = new Map<string | null, Topic[]>();
  for (const t of d.topics) {
    const group = groups.get(t.parentId) ?? [];
    group.push(t);
    groups.set(t.parentId, group);
  }
  for (const group of groups.values())
    group
      .sort((a, b) => a.order - b.order)
      .forEach((t, i) => {
        t.order = i;
      });
}
export function applyCommand(document: MindmapDocument, command: Command): MindmapDocument {
  const d = structuredClone(document),
    byId = new Map(d.topics.map((t) => [t.id, t]));
  const get = (id: string) => {
    const t = byId.get(id);
    if (!t) throw Error('主题已不存在。');
    return t;
  };
  switch (command.type) {
    case 'batch': return validateDocument(command.commands.reduce((current, c) => applyCommand(current, c), document));
    case 'add': {
      if (command.parentId) get(command.parentId).collapsed = false;
      const group = children(d, command.parentId),
        at = command.afterId ? group.findIndex((t) => t.id === command.afterId) + 1 : group.length;
      group.slice(at).forEach((t) => {
        t.order++;
      });
      d.topics.push({
        id: command.id ?? uid(),
        mapId: d.id,
        parentId: command.parentId,
        role: command.parentId ? 'topic' : 'free',
        order: at,
        text: command.parentId ? '新主题' : '自由主题',
        note: '',
        side: command.parentId ? get(command.parentId).side : 'auto',
        collapsed: false,
        locked: false,
        x: command.position?.x ?? 350,
        y: command.position?.y ?? 250,
        style: defaultStyle(),
        styleOverrides: {},
      });
      break;
    }
    case 'theme':
      d.theme = command.theme;
      if (command.clearOverrides)
        for (const t of d.topics) {
          t.styleOverrides = {};
          delete t.branchStyle;
        }
      break;
    case 'format':
      for (const id of command.ids) {
        const t = get(id);
        if (command.scope === 'branch') {
          if (t.parentId !== d.rootId) throw Error('仅一级分支可设置继承样式。');
          t.branchStyle = command.replace ? { ...command.style } : { ...t.branchStyle, ...command.style };
          for (const key of command.unset ?? []) delete t.branchStyle[key];
        } else {
          t.styleOverrides = command.replace
            ? { ...command.style }
            : { ...(t.styleOverrides ?? t.style), ...command.style };
          for (const key of command.unset ?? []) delete t.styleOverrides[key];
        }
      }
      break;
    case 'topics':
      for (const id of command.ids) {
        const t = get(id);
        Object.assign(t, command.patch);
        if (command.style) {
          Object.assign(t.style, command.style);
          if (t.styleOverrides) Object.assign(t.styleOverrides, command.style);
        }
      }
      break;
    case 'document':
      Object.assign(d, command.patch);
      break;
    case 'positions':
      for (const p of command.positions) {
        const t = get(p.id);
        if (!t.locked) {
          t.x = p.x;
          t.y = p.y;
        }
      }
      break;
    case 'lock':
      for (const id of command.ids) {
        const t = get(id),
          position = command.positions.find((p) => p.id === id);
        if (position) {
          t.x = position.x;
          t.y = position.y;
        }
        t.locked = command.locked;
      }
      break;
    case 'move': {
      const ids = topSelection(d, command.ids);
      if (ids.includes(d.rootId)) throw Error('中心主题不能移动到其他父级。');
      if (command.parentId && descendants(d, ids).has(command.parentId)) throw Error('不能移入自身或后代。');
      if (command.parentId) get(command.parentId).collapsed = false;
      const group = children(d, command.parentId).filter((t) => !ids.includes(t.id));
      group.splice(Math.max(0, Math.min(command.index, group.length)), 0, ...ids.map(get));
      group.forEach((t, i) => {
        t.parentId = command.parentId;
        t.role = t.id === d.rootId ? 'main' : command.parentId ? 'topic' : 'free';
        t.order = i;
        if (command.side) t.side = command.side;
      });
      break;
    }
    case 'delete': {
      const roots = topSelection(d, command.ids);
      if (roots.includes(d.rootId)) throw Error('中心主题不能通过主题删除命令移除。');
      const removed = command.promote ? new Set(roots) : descendants(d, roots);
      if (command.promote)
        for (const id of roots) {
          const t = get(id),
            group = children(d, t.parentId),
            promoted = children(d, id);
          const next = group.flatMap((s) => (s.id === id ? promoted : [s]));
          next.forEach((s, i) => {
            s.parentId = t.parentId;
            s.role = s.parentId ? 'topic' : 'free';
            s.order = i;
          });
        }
      d.topics = d.topics.filter((t) => !removed.has(t.id));
      d.relationships = d.relationships.filter((r) => !removed.has(r.sourceId) && !removed.has(r.targetId));
      break;
    }
    case 'relationship': {
      const index = d.relationships.findIndex((r) => r.id === command.relationship.id);
      if (index < 0) d.relationships.push(command.relationship);
      else d.relationships[index] = command.relationship;
      break;
    }
    case 'deleteRelationship':
      d.relationships = d.relationships.filter((r) => r.id !== command.id);
      break;
    case 'paste': {
      get(command.parentId).collapsed = false;
      const remap = new Map(command.branch.topics.map((t) => [t.id, uid()]));
      const firstOrder = children(d, command.parentId).length;
      const rootOrders = new Map(command.branch.roots.map((id, i) => [id, firstOrder + i]));
      d.topics.push(
        ...command.branch.topics.map((t) => ({
          ...structuredClone(t),
          id: remap.get(t.id)!,
          mapId: d.id,
          parentId: command.branch.roots.includes(t.id) ? command.parentId : remap.get(t.parentId!)!,
          role: 'topic' as const,
          order: rootOrders.get(t.id) ?? t.order,
          x: t.x + 40,
          y: t.y + 40,
        })),
      );
      d.relationships.push(
        ...command.branch.relationships.map((r) => ({
          ...r,
          id: uid(),
          mapId: d.id,
          sourceId: remap.get(r.sourceId)!,
          targetId: remap.get(r.targetId)!,
        })),
      );
      break;
    }
  }
  normalize(d);
  // Promotion includes affected cross-links in the explicit deletion preview. Other
  // commands reject duplicate tree links so a move never silently discards a relation.
  if (command.type === 'delete' && command.promote) {
    const parents = new Map(d.topics.map((t) => [t.id, t.parentId]));
    d.relationships = d.relationships.filter(
      (r) => parents.get(r.sourceId) !== r.targetId && parents.get(r.targetId) !== r.sourceId,
    );
  }
  return validateDocument(d);
}
export const exchangeSchema = z.strictObject({
  format: z.literal('mosaicmind-mindmap'),
  formatVersion: z.literal(1),
  document: documentSchema,
});
export function importDocument(raw: unknown, projectId: string | null): MindmapDocument {
  const source = validateDocument(exchangeSchema.parse(raw).document),
    mapId = uid(),
    remap = new Map(source.topics.map((t) => [t.id, uid()]));
  return validateDocument({
    ...source,
    id: mapId,
    projectId,
    rootId: remap.get(source.rootId)!,
    topics: source.topics.map((t) => ({
      ...t,
      id: remap.get(t.id)!,
      mapId,
      parentId: t.parentId ? remap.get(t.parentId)! : null,
    })),
    relationships: source.relationships.map((r) => ({
      ...r,
      id: uid(),
      mapId,
      sourceId: remap.get(r.sourceId)!,
      targetId: remap.get(r.targetId)!,
    })),
  });
}
