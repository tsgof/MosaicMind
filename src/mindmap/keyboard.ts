import { children, previewMove, topSelection, type Command, type MindmapDocument, type Topic } from './domain';
import type { Position } from './layout';
export function protectedKey(
  event: { defaultPrevented: boolean; repeat: boolean; isComposing?: boolean; keyCode: number },
  composing: boolean,
) {
  return event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || composing;
}
export function textTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest(
      'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]',
    )
  );
}
export function shortcutTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !textTarget(target) &&
    !target.closest('dialog,[role="dialog"],[role="menu"],[role="menuitem"],button,a,[role="button"]') &&
    !!target.closest('[data-map-keys]')
  );
}
export type StructureAction = 'levelUp' | 'levelDown' | 'moveUp' | 'moveDown';
export const shortcuts: Record<string, string> = {
  child: 'Insert',
  sibling: 'Enter',
  edit: 'F2',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  copy: 'Ctrl+C',
  cut: 'Ctrl+X',
  paste: 'Ctrl+V',
  delete: 'Delete',
  levelUp: 'Alt+Shift+←',
  levelDown: 'Alt+Shift+→',
  moveUp: 'Alt+Shift+↑',
  moveDown: 'Alt+Shift+↓',
};
export function structureMove(
  d: MindmapDocument,
  selected: string[],
  action: StructureAction,
): Extract<Command, { type: 'move' }> | null {
  const ids = topSelection(d, selected),
    roots = ids.map((id) => d.topics.find((t) => t.id === id)!);
  const first = roots[0];
  if (!first || ids.includes(d.rootId) || roots.some((t) => t.parentId !== first.parentId)) return null;
  const siblings = children(d, first.parentId),
    indices = ids.map((id) => siblings.findIndex((t) => t.id === id));
  // Non-contiguous selections would unexpectedly pull unselected siblings apart.
  if (indices.some((at, i) => i > 0 && at !== indices[i - 1]! + 1)) return null;
  const before = siblings[indices[0]! - 1],
    after = siblings[indices.at(-1)! + 1];
  if (action === 'moveUp') return before ? previewMove(d, ids, before.id, 'before') : null;
  if (action === 'moveDown') return after ? previewMove(d, ids, after.id, 'after') : null;
  if (action === 'levelDown') return before ? previewMove(d, ids, before.id, 'child') : null;
  const parent = d.topics.find((t) => t.id === first.parentId);
  const command = parent && parent.role !== 'main' ? previewMove(d, ids, parent.id, 'after') : null;
  if (command && parent?.parentId === d.rootId && d.layout === 'bilateral') {
    const index = children(d, d.rootId).findIndex((t) => t.id === parent.id);
    command.side = parent.side === 'auto' ? (index % 2 === 0 ? 'right' : 'left') : parent.side;
  }
  return command;
}
export interface Navigation {
  id: string;
  fold?: { id: string; collapsed: boolean };
}
export function visibleTopics(d: MindmapDocument, folds: Record<string, boolean> = {}): Topic[] {
  const groups = new Map<string | null, Topic[]>();
  for (const t of d.topics) {
    const group = groups.get(t.parentId) ?? [];
    group.push(t);
    groups.set(t.parentId, group);
  }
  for (const group of groups.values()) group.sort((a, b) => a.order - b.order);
  const stack = [...(groups.get(null) ?? [])].reverse(),
    rows: Topic[] = [];
  while (stack.length) {
    const t = stack.pop()!;
    rows.push(t);
    if (!(folds[t.id] ?? t.collapsed)) stack.push(...[...(groups.get(t.id) ?? [])].reverse());
  }
  return rows;
}
export function outlineNavigation(
  d: MindmapDocument,
  selected: string[],
  key: string,
  folds: Record<string, boolean> = {},
): Navigation | null {
  const rows = visibleTopics(d, folds);
  const t = rows.find((t) => selected.includes(t.id));
  if (!t) return { id: d.rootId };
  const index = rows.indexOf(t),
    cs = children(d, t.id),
    collapsed = folds[t.id] ?? t.collapsed;
  if (key === 'Home') return { id: rows[0]!.id };
  if (key === 'End') return { id: rows.at(-1)!.id };
  if (key === 'ArrowDown' || key === 'ArrowUp')
    return { id: rows[Math.max(0, Math.min(rows.length - 1, index + (key === 'ArrowDown' ? 1 : -1)))]!.id };
  if (key === 'ArrowRight' && cs.length)
    return collapsed ? { id: t.id, fold: { id: t.id, collapsed: false } } : { id: cs[0]!.id };
  if (key === 'ArrowLeft')
    return cs.length && !collapsed ? { id: t.id, fold: { id: t.id, collapsed: true } } : { id: t.parentId ?? t.id };
  return { id: t.id };
}
export function canvasNavigation(
  d: MindmapDocument,
  selected: string[],
  key: string,
  positions: Position[],
): Navigation | null {
  const byId = new Map(positions.map((p) => [p.id, p]));
  const topicsById = new Map(d.topics.map((t) => [t.id, t]));
  const topic = visibleTopics(d, Object.fromEntries(d.topics.map((t) => [t.id, false]))).find(
    (t) => selected.includes(t.id) && byId.has(t.id),
  );
  if (!topic) return byId.has(d.rootId) ? { id: d.rootId } : null;
  const source = byId.get(topic.id)!;
  const cx = source.x + source.width / 2,
    cy = source.y + source.height / 2;
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const direction = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
  const candidates = d.topics
    .filter((t) => {
      const p = byId.get(t.id);
      if (!p || t.id === topic.id) return false;
      if (vertical)
        return (
          t.parentId === topic.parentId &&
          (topic.parentId !== d.rootId || p.side === source.side) &&
          t.role !== 'main' &&
          topic.role !== 'main'
        );
      return t.id === topic.parentId || t.parentId === topic.id;
    })
    .map((t) => byId.get(t.id)!)
    .filter((p) => (vertical ? p.y + p.height / 2 - cy : p.x + p.width / 2 - cx) * direction > 1);
  candidates.sort((a, b) => {
    const dy = (p: Position) => Math.abs(p.y + p.height / 2 - cy);
    const dx = (p: Position) => Math.abs(p.x + p.width / 2 - cx);
    return dy(a) - dy(b) || dx(a) - dx(b) || topicsById.get(a.id)!.order - topicsById.get(b.id)!.order;
  });
  return { id: candidates[0]?.id ?? topic.id };
}
/** Keep zoom fixed; pan only far enough to bring a target within viewport margins. */
export function revealViewport(
  viewport: { x: number; y: number; zoom: number },
  target: Position,
  width: number,
  height: number,
) {
  const axis = (origin: number, size: number, offset: number, available: number) => {
    const start = origin * viewport.zoom + offset,
      end = start + size * viewport.zoom;
    return start < 20 ? offset + 20 - start : end > available - 20 ? offset + available - 20 - end : offset;
  };
  return {
    ...viewport,
    x: axis(target.x, target.width, viewport.x, width),
    y: axis(target.y, target.height, viewport.y, height),
  };
}
