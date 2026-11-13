import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useStore } from 'zustand';
import { relationVisibility } from './relationships';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { previewMove, topSelection, type MindmapDocument, type Topic, type MovePlacement } from './domain';
import type { MindmapWorkspace } from './workspace';
const ROW_HEIGHT = 38;
interface DropPreview {
  targetId: string;
  placement: MovePlacement;
  label: string;
}
interface DragSession {
  ids: string[];
  x: number;
  y: number;
  hover: string | null;
  since: number;
}
export function Outline({ document: d, workspace }: { document: MindmapDocument; workspace: MindmapWorkspace }) {
  const [top, setTop] = useState(0),
    [drop, setDrop] = useState<DropPreview | null>(null),
    [draggedId, setDraggedId] = useState<string | null>(null),
    [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const treeRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragSession | null>(null);
  const cleanupDrag = useRef<() => void>(() => undefined);
  const search = useStore(workspace.search.store);
  const sessionFolds = workspace.get(d.id)?.navigationCollapsed;
  const searchId = search.open && search.mapId === d.id ? search.ids[search.active] : undefined;
  const folds = useMemo(
    () => ({ ...sessionFolds, ...(search.open && search.mapId === d.id ? search.folds : {}) }),
    [sessionFolds, search.open, search.mapId, search.folds, d.id],
  );
  const relationCounts = useMemo(() => relationVisibility(d, folds).counts, [d, folds]);
  const activeRelation = d.relationships.find((r) => r.id === workspace.get()?.relationId);
  const collapsed = (t: Topic) => folds?.[t.id] ?? t.collapsed;
  const rows = useMemo(() => {
    const groups = new Map<string | null, Topic[]>();
    for (const t of d.topics) {
      const g = groups.get(t.parentId) ?? [];
      g.push(t);
      groups.set(t.parentId, g);
    }
    for (const g of groups.values()) g.sort((a, b) => a.order - b.order);
    const roots = groups.get(null) ?? [];
    const result: { topic: Topic; depth: number; children: number; position: number; size: number }[] = [],
      stack = roots.map((topic, i) => ({ topic, depth: 0, position: i + 1, size: roots.length })).reverse();
    while (stack.length) {
      const row = stack.pop()!;
      const cs = groups.get(row.topic.id) ?? [];
      result.push({ ...row, children: cs.length });
      if (!(folds?.[row.topic.id] ?? row.topic.collapsed) || expanded.has(row.topic.id))
        stack.push(
          ...cs.map((topic, i) => ({ topic, depth: row.depth + 1, position: i + 1, size: cs.length })).reverse(),
        );
    }
    return result;
  }, [d, expanded, folds]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const selection = workspace.get()?.view.selection ?? [],
    start = Math.max(0, Math.floor(top / 38) - 8),
    slice = rows.slice(start, start + 48).map((row, i) => ({ ...row, index: start + i }));
  const selected = new Set(selection);
  const selectedId = searchId ?? rows.find((row) => selected.has(row.topic.id))?.topic.id;
  // Keep both the drag source and active descendant in the accessibility tree even
  // when manual scrolling moves them outside the virtual viewport.
  for (const id of new Set([draggedId, selectedId])) {
    const index = rows.findIndex((row) => row.topic.id === id);
    if (index >= 0 && !slice.some((row) => row.index === index)) slice.push({ ...rows[index]!, index });
  }
  const scrolledSelection = useRef<string | undefined>(undefined);
  useEffect(() => {
    const key = `${d.id}:${selectedId ?? ''}`;
    if (scrolledSelection.current === key) return;
    scrolledSelection.current = key;
    const tree = treeRef.current,
      index = rows.findIndex((row) => row.topic.id === selectedId);
    if (!tree || index < 0 || drag.current) return;
    if (index * 38 < tree.scrollTop) tree.scrollTop = index * 38;
    else if ((index + 1) * 38 > tree.scrollTop + tree.clientHeight)
      tree.scrollTop = (index + 1) * 38 - tree.clientHeight;
    setTop(tree.scrollTop);
  }, [rows, selectedId, d.id]);
  const searchScroll = useRef<number | null>(null);
  useEffect(() => {
    const tree = treeRef.current;
    if (!tree) return;
    if (search.open && search.mapId === d.id && searchScroll.current === null) searchScroll.current = tree.scrollTop;
    if (!search.open && searchScroll.current !== null) {
      tree.scrollTop = searchScroll.current;
      searchScroll.current = null;
      setTop(tree.scrollTop);
    }
  }, [search.open, search.mapId, d.id]);
  useEffect(() => () => cleanupDrag.current(), [d, workspace]);
  const startDrag = (ids: string[], x: number, y: number) => {
    cleanupDrag.current();
    const tree = treeRef.current!;
    let frame = 0;
    let lastTime = performance.now();
    drag.current = { ids, x, y, hover: null, since: lastTime };
    const cancel = () => {
      drag.current = null;
      cancelAnimationFrame(frame);
      setDrop(null);
      setDraggedId(null);
      setExpanded(new Set());
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('dragend', cancel);
      window.removeEventListener('drop', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('dragleave', leave);
      unsubscribe();
      cleanupDrag.current = () => undefined;
    };
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    const leave = (e: DragEvent) => {
      if (
        !e.relatedTarget &&
        (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight)
      )
        cancel();
    };
    const unsubscribe = workspace.store.subscribe(() => {
      const s = workspace.get();
      if (s?.document !== d || !workspace.canEdit() || s.edit) cancel();
    });
    cleanupDrag.current = cancel;
    window.addEventListener('keydown', keydown, true);
    window.addEventListener('dragend', cancel);
    window.addEventListener('drop', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('dragleave', leave);
    const tick = (time: number) => {
      const current = drag.current;
      if (!current) return;
      const rect = tree.getBoundingClientRect();
      const inside =
        current.x >= rect.left && current.x < rect.right && current.y >= rect.top && current.y < rect.bottom;
      if (inside) {
        const edge = Math.min(44, rect.height / 3);
        const velocity =
          current.y < rect.top + edge
            ? -Math.min(1, (rect.top + edge - current.y) / edge)
            : current.y > rect.bottom - edge
              ? Math.min(1, (current.y - rect.bottom + edge) / edge)
              : 0;
        tree.scrollTop = Math.max(
          0,
          Math.min(
            rowsRef.current.length * ROW_HEIGHT - tree.clientHeight,
            tree.scrollTop + velocity * Math.min(40, time - lastTime) * 0.55,
          ),
        );
        setTop(tree.scrollTop);
        updateDrop(time);
      } else {
        current.hover = null;
        setDrop(null);
      }
      lastTime = time;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  const updateDrop = (time: number) => {
    const current = drag.current,
      tree = treeRef.current;
    if (!current || !tree) return null;
    const rect = tree.getBoundingClientRect();
    if (current.x < rect.left || current.x >= rect.right || current.y < rect.top || current.y >= rect.bottom) {
      current.hover = null;
      setDrop(null);
      return null;
    }
    const offset = current.y - rect.top + tree.scrollTop;
    const row = rowsRef.current[Math.floor(offset / ROW_HEIGHT)];
    const fraction = (offset % ROW_HEIGHT) / ROW_HEIGHT;
    const placement: MovePlacement = fraction < 0.25 ? 'before' : fraction > 0.75 ? 'after' : 'child';
    const command = row && previewMove(d, current.ids, row.topic.id, placement);
    if (!row || !command) {
      current.hover = null;
      setDrop(null);
      return null;
    }
    const hover = row.topic.id;
    if (current.hover !== hover) {
      current.hover = hover;
      current.since = time;
    }
    if (row.children && collapsed(row.topic) && time - current.since >= 650) {
      setExpanded((previous) => (previous.has(hover) ? previous : new Set([...previous, hover])));
    }
    const next = {
      targetId: row.topic.id,
      placement,
      label: `${placement === 'before' ? '插入到前面' : placement === 'after' ? '插入到后面' : '成为子主题'} · ${row.topic.text || '空主题'} · 松手应用，Esc 取消`,
    };
    setDrop((previous) => (previous?.targetId === next.targetId && previous.placement === placement ? previous : next));
    return command;
  };
  return (
    <div className="map-outline-shell">
      <div
        className="map-outline"
        ref={treeRef}
        data-map-keys
        role="tree"
        aria-label="可编辑导图大纲"
        aria-multiselectable="true"
        aria-describedby={`map-outline-help-${d.id}`}
        aria-activedescendant={
          selectedId && slice.some((row) => row.topic.id === selectedId) ? `map-outline-${selectedId}` : undefined
        }
        tabIndex={0}
        onScroll={(e) => {
          setTop(e.currentTarget.scrollTop);
          if (drag.current) updateDrop(performance.now());
        }}
        onDragOver={(e) => {
          if (!drag.current) return;
          e.preventDefault();
          drag.current.x = e.clientX;
          drag.current.y = e.clientY;
          e.dataTransfer.dropEffect = updateDrop(performance.now()) ? 'move' : 'none';
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null) && drag.current) {
            drag.current.x = -1;
            drag.current.hover = null;
            setDrop(null);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          const current = drag.current;
          if (!current) return;
          current.x = e.clientX;
          current.y = e.clientY;
          const command = updateDrop(performance.now());
          cleanupDrag.current();
          if (command && e.dataTransfer.getData('application/x-mosaic-topic') === d.id)
            workspace.moveFromSnapshot(d, command);
        }}
      >
        <VectorCopy as="div" role="presentation" style={{ height: rows.length * 38, position: 'relative' }}>
          {slice.map(({ topic: t, depth, children: count, position, size, index }) => (
            <VectorCopy
              as="div"
              key={t.id}
              role="treeitem"
              id={`map-outline-${t.id}`}
              aria-label={t.text || '空主题'}
              aria-level={depth + 1}
              aria-posinset={position}
              aria-setsize={size}
              aria-selected={selected.has(t.id)}
              aria-expanded={count ? !collapsed(t) || expanded.has(t.id) : undefined}
              className={`map-outline-row ${selected.has(t.id) ? 'selected' : ''} ${searchId === t.id ? 'is-search-active' : ''} ${activeRelation && [activeRelation.sourceId, activeRelation.targetId].includes(t.id) ? 'relation-endpoint' : ''} ${drop?.targetId === t.id ? `drop-${drop.placement}` : ''}`}
              style={{ top: index * 38, paddingLeft: Math.min(depth, 12) * 22 + 12 }}
              draggable={t.role !== 'main' && workspace.canEdit()}
              onDragStart={(e) => {
                const session = workspace.get();
                const ids = topSelection(d, selected.has(t.id) ? selection : [t.id]);
                if (!workspace.canEdit() || session?.edit || session?.document !== d || ids.includes(d.rootId)) {
                  e.preventDefault();
                  return;
                }
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('application/x-mosaic-topic', d.id);
                startDrag(ids, e.clientX, e.clientY);
                setDraggedId(t.id);
              }}
              onClick={(e) => {
                treeRef.current?.focus({ preventScroll: true });
                workspace.select(
                  e.ctrlKey || e.metaKey || e.shiftKey
                    ? selected.has(t.id)
                      ? selection.filter((id) => id !== t.id)
                      : [...selection, t.id]
                    : [t.id],
                );
              }}
              onDoubleClick={() => workspace.beginEdit(t.id)}
            >
              <VectorButton
                type="button"
                className="map-outline-fold icon-button"
                tabIndex={-1}
                aria-label={collapsed(t) && !expanded.has(t.id) ? `展开 ${t.text}` : `折叠 ${t.text}`}
                disabled={!count}
                onClick={(e) => {
                  e.stopPropagation();
                  workspace.command({ type: 'topics', ids: [t.id], patch: { collapsed: !collapsed(t) } });
                }}
              >
                {collapsed(t) && !expanded.has(t.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              </VectorButton>
              <VectorCopy as="span">{t.text || '空主题'}</VectorCopy>
              {relationCounts.has(t.id) && (
                <VectorCopy as="small" title="隐藏后代相关关系，按 ID 去重；内部关系仅计一次">
                  关系 {relationCounts.get(t.id)!.total} · 内部 {relationCounts.get(t.id)!.internal}
                </VectorCopy>
              )}
              {expanded.has(t.id) && <VectorCopy as="small">临时展开</VectorCopy>}
            </VectorCopy>
          ))}
        </VectorCopy>
      </div>
      <VectorCopy as="div" id={`map-outline-help-${d.id}`} className="map-outline-hint" role="status">
        {drop?.label ??
          (drag.current
            ? '拖到行上/下沿排序，中部换父；停留可临时展开'
            : '拖动排序或换父；也可使用属性面板的父主题与同级排序控件')}
      </VectorCopy>
    </div>
  );
}
