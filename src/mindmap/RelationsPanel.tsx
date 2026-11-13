import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useState } from 'react';
import { descendants, type MindmapDocument } from './domain';
import { relationVisibility, relatedDirection } from './relationships';
import type { MindmapWorkspace } from './workspace';
export function RelationsPanel({
  workspace,
  document: d,
  ids = [],
}: {
  workspace: MindmapWorkspace;
  document: MindmapDocument;
  ids?: string[];
}) {
  const [limit, setLimit] = useState(40);
  const folds = workspace.get()!.navigationCollapsed;
  const visibility = relationVisibility(d, folds);
  const byId = new Map(d.topics.map((t) => [t.id, t]));
  const scope = new Set(ids);
  const collapsed = ids.filter((id) => {
    const t = byId.get(id);
    return t && (folds[id] ?? t.collapsed);
  });
  for (const id of descendants(d, collapsed)) scope.add(id);
  const hidden = new Set(visibility.hidden.map((r) => r.id));
  const relations = ids.length
    ? d.relationships.filter((r) => scope.has(r.sourceId) || scope.has(r.targetId))
    : visibility.hidden;
  return (
    <details className="map-relations-panel">
      <VectorCopy as="summary">
        {ids.length ? '相关关系' : '隐藏关系'}（{relations.length}）
      </VectorCopy>
      {!relations.length && (
        <VectorCopy as="p" className="muted-copy">
          {ids.length ? '所选节点没有相关关系。' : '没有因折叠而隐藏的关系。'}
        </VectorCopy>
      )}
      <ul>
        {relations.slice(0, limit).map((r) => (
          <li key={r.id}>
            <VectorCopy as="span">
              {ids.length ? relatedDirection(r, scope) + ' · ' : ''}
              {r.label || '未命名关系'}
              {hidden.has(r.id) ? ' · 隐藏' : ''}
            </VectorCopy>
            <VectorCopy as="span">
              {byId.get(r.sourceId)?.text || '空主题'}{' '}
              {r.direction === 'none' ? '—' : r.direction === 'both' ? '↔' : '→'}{' '}
              {byId.get(r.targetId)?.text || '空主题'}
            </VectorCopy>
            <VectorButton
              type="button"
              aria-label={`定位关系 ${r.label || r.id}`}
              onClick={() => workspace.revealRelationship(r.id)}
            >
              展开并定位
            </VectorButton>
          </li>
        ))}
      </ul>
      {relations.length > limit && (
        <VectorButton type="button" onClick={() => setLimit(limit + 40)}>
          再显示 40 条
        </VectorButton>
      )}
      <VectorCopy as="p" className="muted-copy">
        折叠节点计数按关系 ID 去重，内部关系计一次。跨两个折叠区域的关系两侧各计一次；此列表每条仅列一次。
      </VectorCopy>
    </details>
  );
}
