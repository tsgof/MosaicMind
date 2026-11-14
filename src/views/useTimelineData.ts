import { useCallback, useEffect, useState } from 'react';
import type { ExplorerEntity, ExplorerTimelineEvent } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';

/** Query state is separate from editable date drafts. Selection refresh must
 * not schedule another query, or a completed history operation can remount a
 * newly edited date field on a later automatic reload. */
export function useTimelineData(repository: ExplorerRepository, projectId: string | null | undefined, from: string, to: string, entityId: string) {
  const [events, setEvents] = useState<ExplorerTimelineEvent[]>([]);
  const [entities, setEntities] = useState<ExplorerEntity[]>([]);
  const [sources, setSources] = useState<Awaited<ReturnType<ExplorerRepository['listCanvasSources']>>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ExplorerTimelineEvent | null>(null);
  const reload = useCallback(async () => {
    if (projectId === undefined) return;
    setLoading(true);
    setError(null);
    try {
      const [page, entityRows, sourceRows] = await Promise.all([
        repository.listTimelineEvents(projectId, {
          ...(from ? { from: new Date(`${from}T00:00:00.000Z`).toISOString() } : {}),
          ...(to ? { to: new Date(`${to}T23:59:59.999Z`).toISOString() } : {}),
          ...(entityId ? { entityId } : {}),
          limit: 500,
        }),
        repository.listEntities(projectId, '', 500),
        repository.listCanvasSources(projectId, 1000),
      ]);
      setEvents(page.events);
      setEntities(entityRows);
      setSources(
        sourceRows.filter(
          (item) =>
            item.sourceType === 'entity' ||
            item.sourceType === 'note' ||
            item.sourceType === 'asset' ||
            item.sourceType === 'evidence',
        ),
      );
      setSelected(current => current ? page.events.find(event => event.id === current.id) ?? null : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法加载时间线事件。');
    } finally {
      setLoading(false);
    }
  }, [projectId, repository, from, to, entityId]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void reload();
    }, 2000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [reload]);

  return { events, setEvents, entities, sources, loading, error, setError, selected, setSelected, reload };
}
