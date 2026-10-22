import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { children, type MindmapDocument, type Topic } from './domain';
import type { MindmapWorkspace } from './workspace';
export function Outline({ document: d, workspace }: { document: MindmapDocument; workspace: MindmapWorkspace }) {
  const [top, setTop] = useState(0),
    [dragged, setDragged] = useState<string | null>(null),
    [drop, setDrop] = useState<string | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => {
    const groups = new Map<string | null, Topic[]>();
    for (const t of d.topics) {
      const g = groups.get(t.parentId) ?? [];
      g.push(t);
      groups.set(t.parentId, g);
    }
    for (const g of groups.values()) g.sort((a, b) => a.order - b.order);
    const result: { topic: Topic; depth: number; children: number }[] = [],
      stack = (groups.get(null) ?? []).map((topic) => ({ topic, depth: 0 })).reverse();
    while (stack.length) {
      const row = stack.pop()!;
      const cs = groups.get(row.topic.id) ?? [];
      result.push({ ...row, children: cs.length });
      if (!row.topic.collapsed) stack.push(...cs.map((topic) => ({ topic, depth: row.depth + 1 })).reverse());
    }
    return result;
  }, [d]);
  const selection = workspace.get()?.view.selection ?? [],
    start = Math.max(0, Math.floor(top / 38) - 8),
    slice = rows.slice(start, start + 48);
  const selectedId = selection.length === 1 ? selection[0] : undefined;
  useEffect(() => {
    const tree = treeRef.current,
      index = rows.findIndex((row) => row.topic.id === selectedId);
    if (!tree || index < 0) return;
    if (index * 38 < tree.scrollTop) tree.scrollTop = index * 38;
    else if ((index + 1) * 38 > tree.scrollTop + tree.clientHeight)
      tree.scrollTop = (index + 1) * 38 - tree.clientHeight;
  }, [rows, selectedId]);
  return (
    <div
      className="map-outline"
      ref={treeRef}
      role="tree"
      aria-label="可编辑导图大纲"
      tabIndex={0}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: rows.length * 38, position: 'relative' }}>
        {slice.map(({ topic: t, depth, children: count }, i) => (
          <div
            key={t.id}
            role="treeitem"
            aria-level={depth + 1}
            aria-selected={selection.includes(t.id)}
            aria-expanded={count ? !t.collapsed : undefined}
            className={`map-outline-row ${selection.includes(t.id) ? 'selected' : ''} ${drop === t.id ? 'drop' : ''}`}
            style={{ top: (start + i) * 38, paddingLeft: Math.min(depth, 12) * 22 + 12 }}
            draggable={t.role !== 'main' && workspace.canEdit()}
            onDragStart={(e) => {
              if (t.role === 'main') {
                e.preventDefault();
                return;
              }
              setDragged(t.id);
              e.dataTransfer.setData('application/x-mosaic-topic', t.id);
            }}
            onDragOver={(e) => {
              if (dragged) {
                e.preventDefault();
                setDrop(t.id);
              }
            }}
            onDragEnd={() => {
              setDragged(null);
              setDrop(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged && e.dataTransfer.getData('application/x-mosaic-topic') === dragged)
                workspace.command({
                  type: 'move',
                  ids: selection.includes(dragged) ? selection : [dragged],
                  parentId: t.id,
                  index: children(d, t.id).length,
                });
              setDragged(null);
              setDrop(null);
            }}
            onClick={(e) =>
              workspace.select(
                e.ctrlKey || e.metaKey || e.shiftKey
                  ? selection.includes(t.id)
                    ? selection.filter((id) => id !== t.id)
                    : [...selection, t.id]
                  : [t.id],
              )
            }
            onDoubleClick={() => workspace.beginEdit(t.id)}
          >
            <button
              type="button"
              className="map-outline-fold icon-button"
              aria-label={t.collapsed ? `展开 ${t.text}` : `折叠 ${t.text}`}
              disabled={!count}
              onClick={(e) => {
                e.stopPropagation();
                workspace.command({ type: 'topics', ids: [t.id], patch: { collapsed: !t.collapsed } });
              }}
            >
              {t.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
            <span>{t.text || '空主题'}</span>
            {drop === t.id && <small>移为此主题的子主题</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
