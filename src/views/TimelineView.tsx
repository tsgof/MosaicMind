import { TimelineCard, TimelineCluster } from './TimelineSurface';
import { VectorField } from '../ui/VectorField';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarClock, ChevronDown, LoaderCircle, Plus, Redo2, Undo2 } from 'lucide-react';
import type { ExplorerEntity, ExplorerEvidence, ExplorerTimelineEvent } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import { useExplorerHistory } from '../state/useExplorerHistory';

interface TimelineViewProps {
  projectId: string | null | undefined;
  repository: ExplorerRepository;
  onEntitySelect(entity: ExplorerEntity): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
}

type Granularity = 'day' | 'month' | 'year';
function dateBucket(event: ExplorerTimelineEvent, granularity: Granularity): string {
  const date = new Date(event.occurredAt);
  if (granularity === 'year') return `${date.getFullYear()}`;
  if (granularity === 'month') return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return date.toISOString().slice(0, 10);
}

function localDate(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function TimelineView({
  projectId,
  repository,
  onEntitySelect,
  onOpenNote,
  onSelectAsset,
  onEventSelect,
}: TimelineViewProps) {
  const [events, setEvents] = useState<ExplorerTimelineEvent[]>([]);
  const [entities, setEntities] = useState<ExplorerEntity[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [eventType, setEventType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [granularity, setGranularity] = useState<Granularity>('day');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const {
    undoEntries,
    redoEntries,
    refresh: refreshHistory,
    apply: applyHistory,
  } = useExplorerHistory(repository, projectId, 'timeline', projectId ?? null);
  const [selected, setSelected] = useState<ExplorerTimelineEvent | null>(null);
  const [selectedEvidence, setSelectedEvidence] = useState<ExplorerEvidence | null>(null);
  const [dateDraft, setDateDraft] = useState<{ event: ExplorerTimelineEvent; value: string } | null>(null);
  const [sources, setSources] = useState<Awaited<ReturnType<ExplorerRepository['listCanvasSources']>>>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(localDate(new Date().toISOString()));
  const [newType, setNewType] = useState('event');
  const [newSource, setNewSource] = useState('');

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
      if (selected) setSelected(page.events.find((event) => event.id === selected.id) ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法加载时间线事件。');
    } finally {
      setLoading(false);
    }
  }, [projectId, repository, from, to, entityId, selected]);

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

  const filtered = useMemo(
    () =>
      events.filter(
        (event) =>
          (!eventType || event.eventType === eventType) &&
          (!sourceType || event.sourceLinks.some((link) => link.sourceType === sourceType)),
      ),
    [events, eventType, sourceType],
  );
  const clusters = useMemo(() => {
    const grouped = new Map<string, ExplorerTimelineEvent[]>();
    for (const event of filtered) {
      const key = dateBucket(event, granularity);
      grouped.set(key, [...(grouped.get(key) ?? []), event]);
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered, granularity]);

  const saveDate = async (event: ExplorerTimelineEvent, nextDate: string) => {
    if (!nextDate) return;
    const next = new Date(`${nextDate}T12:00:00.000Z`).toISOString();
    if (localDate(event.occurredAt) === nextDate) return;
    setPendingId(event.id);
    setError(null);
    try {
      const updated = await repository.updateTimelineEventDate(projectId ?? null, event.id, next, event.revision);
      await refreshHistory();
      setEvents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSelected((current) => (current?.id === updated.id ? updated : current));
      setDateDraft(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '日期保存失败；事件日期尚未更改。');
    } finally {
      setPendingId(null);
    }
  };

  const undo = async () => {
    if (!undoEntries.length) return;
    try {
      await applyHistory('undo');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '日期历史操作失败。');
    }
  };
  const redoDate = async () => {
    if (!redoEntries.length) return;
    try {
      await applyHistory('redo');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '日期历史操作失败。');
    }
  };

  const createEvent = async (form: FormEvent<HTMLFormElement>) => {
    form.preventDefault();
    if (!newTitle.trim() || !newSource) return;
    const [sourceType, sourceId] = newSource.split(':');
    if (sourceType !== 'entity' && sourceType !== 'note' && sourceType !== 'asset' && sourceType !== 'evidence') return;
    setPendingId('new-event');
    try {
      const created = await repository.createTimelineEvent({
        projectId: projectId ?? null,
        title: newTitle,
        eventType: newType,
        occurredAt: new Date(`${newDate}T12:00:00.000Z`).toISOString(),
        sourceLinks: [{ sourceType, sourceId: sourceId! }],
      });
      await refreshHistory();
      setEvents((current) => [...current, created].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)));
      setNewTitle('');
      setCreateOpen(false);
      setSelected(created);
      onEventSelect?.(created);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '事件创建失败。');
    } finally {
      setPendingId(null);
    }
  };

  const openSource = async (event: ExplorerTimelineEvent, link: ExplorerTimelineEvent['sourceLinks'][number]) => {
    setSelected(event);
    onEventSelect?.(event);
    setSelectedEvidence(null);
    if (link.sourceType === 'entity') {
      const entity = entities.find((item) => item.id === link.sourceId);
      if (entity) onEntitySelect(entity);
    } else if (link.sourceType === 'note') onOpenNote?.(link.sourceId);
    else if (link.sourceType === 'asset') onSelectAsset?.(link.sourceId);
    else if (link.sourceType === 'evidence') {
      try {
        const evidence = await repository.getEvidence(projectId ?? null, link.sourceId);
        setSelectedEvidence(evidence);
        if (evidence.sourceAssetId) onSelectAsset?.(evidence.sourceAssetId);
        else if (evidence.sourceType === 'note') onOpenNote?.(evidence.sourceId);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '无法读取事件证据。');
      }
    }
  };

  return (
    <section className="explorer-view timeline-view" aria-label="时间线视图">
      <header className="explorer-toolbar timeline-toolbar">
        <VectorCopy as="label">
          从<VectorField aria-label="开始日期" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </VectorCopy>
        <VectorCopy as="label">
          到<VectorField aria-label="结束日期" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </VectorCopy>
        <VectorSelect
          aria-label="事件类型筛选"
          value={eventType}
          onChange={(event) => setEventType(event.target.value)}
        >
          <option value="">所有事件类型</option>
          {[...new Set(events.map((item) => item.eventType))].map((kind) => (
            <option key={kind}>{kind}</option>
          ))}
        </VectorSelect>
        <VectorSelect aria-label="关联实体筛选" value={entityId} onChange={(event) => setEntityId(event.target.value)}>
          <option value="">所有实体</option>
          {entities.map((entity) => (
            <option key={entity.id} value={entity.id}>
              {entity.name}
            </option>
          ))}
        </VectorSelect>
        <VectorSelect aria-label="来源筛选" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
          <option value="">所有来源</option>
          <option value="entity">实体</option>
          <option value="note">笔记</option>
          <option value="asset">素材</option>
          <option value="evidence">证据</option>
        </VectorSelect>
        <VectorSelect
          aria-label="时间粒度"
          value={granularity}
          onChange={(event) => setGranularity(event.target.value as Granularity)}
        >
          <option value="day">按日</option>
          <option value="month">按月聚类</option>
          <option value="year">按年聚类</option>
        </VectorSelect>
        <VectorButton
          type="button"
          className="icon-button"
          aria-label="创建时间线事件"
          title="创建时间线事件"
          onClick={() => setCreateOpen((value) => !value)}
        >
          <Plus size={15} />
        </VectorButton>
        <VectorCopy as="span" className="explorer-count">
          {filtered.length} 个事件 · {clusters.length} 个时间簇
        </VectorCopy>
        <VectorButton
          type="button"
          className="icon-button"
          aria-label="撤销日期调整"
          title="撤销日期调整"
          disabled={!undoEntries.length || !!pendingId}
          onClick={() => void undo()}
        >
          <Undo2 size={15} />
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          aria-label="重做日期调整"
          title="重做日期调整"
          disabled={!redoEntries.length || !!pendingId}
          onClick={() => void redoDate()}
        >
          <Redo2 size={15} />
        </VectorButton>
      </header>
      {createOpen && (
        <form className="timeline-create-form" onSubmit={(event) => void createEvent(event)}>
          <VectorCopy as="label">
            事件
            <VectorField
              aria-label="事件名称"
              required
              maxLength={200}
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="事件名称"
            />
          </VectorCopy>
          <VectorCopy as="label">
            日期
            <VectorField
              aria-label="新事件日期"
              required
              type="date"
              value={newDate}
              onChange={(event) => setNewDate(event.target.value)}
            />
          </VectorCopy>
          <VectorCopy as="label">
            类型
            <VectorField
              aria-label="新事件类型"
              required
              maxLength={100}
              value={newType}
              onChange={(event) => setNewType(event.target.value)}
            />
          </VectorCopy>
          <VectorCopy as="label">
            关联来源
            <VectorSelect
              aria-label="事件关联来源"
              required
              value={newSource}
              onChange={(event) => setNewSource(event.target.value)}
            >
              <option value="">选择项目来源</option>
              {sources.map((source) => (
                <option
                  key={`${source.sourceType}:${source.sourceId}`}
                  value={`${source.sourceType}:${source.sourceId}`}
                >
                  {source.title} · {source.subtitle}
                </option>
              ))}
            </VectorSelect>
          </VectorCopy>
          <VectorButton className="primary-button" type="submit" disabled={!!pendingId}>
            <Plus size={14} />
            {pendingId === 'new-event' ? '创建中…' : '创建事件'}
          </VectorButton>
        </form>
      )}
      {error && (
        <VectorCopy as="p" className="explorer-error" role="alert">
          {error}
          <VectorButton type="button" onClick={() => void reload()}>
            重试
          </VectorButton>
        </VectorCopy>
      )}
      <VectorCopy as="div" className="timeline-stage">
        {loading && (
          <VectorCopy as="span" className="view-loading">
            <LoaderCircle size={15} />
            正在加载时间线
          </VectorCopy>
        )}
        {!loading && !clusters.length && (
          <div className="graph-empty">
            <CalendarClock size={20} />
            <VectorCopy as="h2">暂无关联事件</VectorCopy>
            <VectorCopy as="p">时间线只显示已关联项目来源的事件。</VectorCopy>
          </div>
        )}
        {clusters.map(([bucket, items]) => (
          <TimelineCluster key={bucket}>
            <VectorCopy as="h2">
              {bucket}
              <small>{items.length} 个事件</small>
            </VectorCopy>
            {items.map((event) => (
              <TimelineCard
                className={`timeline-event${selected?.id === event.id ? ' selected' : ''}`}
                key={event.id}
                draggable={!pendingId}
                onDragStart={(drag) => drag.dataTransfer.setData('text/mosaicmind-event', event.id)}
                onDragOver={(drag) => drag.preventDefault()}
                onDrop={(drop) => {
                  drop.preventDefault();
                  const id = drop.dataTransfer.getData('text/mosaicmind-event');
                  const moved = events.find((item) => item.id === id);
                  if (moved) setDateDraft({ event: moved, value: localDate(event.occurredAt) });
                }}
              >
                <VectorButton
                  type="button"
                  className="timeline-event-title"
                  onClick={() => {
                    setSelected(event);
                    setSelectedEvidence(null);
                    onEventSelect?.(event);
                    const entityLink = event.sourceLinks.find((link) => link.sourceType === 'entity');
                    if (entityLink) void openSource(event, entityLink);
                  }}
                >
                  {event.title}
                  <small>
                    {event.eventType} · {event.description || '无说明'}
                  </small>
                </VectorButton>
                <VectorCopy as="label" className="timeline-date-label">
                  日期{dateDraft?.event.id === event.id && <VectorCopy as="span">未保存</VectorCopy>}
                  <VectorField
                    aria-label={`${event.title}日期`}
                    type="date"
                    value={dateDraft?.event.id === event.id ? dateDraft.value : localDate(event.occurredAt)}
                    disabled={!!pendingId}
                    onChange={(change) => setDateDraft({ event, value: change.target.value })}
                  />
                </VectorCopy>
                {dateDraft?.event.id === event.id && (
                  <div className="timeline-date-actions">
                    <VectorButton
                      type="button"
                      disabled={!!pendingId || !dateDraft.value}
                      onClick={() => void saveDate(event, dateDraft.value)}
                    >
                      {pendingId === event.id ? '保存中…' : '保存日期'}
                    </VectorButton>
                    <VectorButton type="button" disabled={!!pendingId} onClick={() => setDateDraft(null)}>
                      取消
                    </VectorButton>
                  </div>
                )}
                <VectorButton
                  type="button"
                  className="icon-button timeline-expand"
                  aria-label={`查看${event.title}来源`}
                  onClick={() => setSelected(selected?.id === event.id ? null : event)}
                >
                  <ChevronDown size={15} />
                </VectorButton>
                {selected?.id === event.id && (
                  <VectorCopy as="div" className="timeline-sources">
                    <VectorCopy as="strong">关联来源</VectorCopy>
                    {event.sourceLinks.map((link) => (
                      <VectorButton
                        key={`${link.sourceType}:${link.sourceId}`}
                        type="button"
                        onClick={() => void openSource(event, link)}
                      >
                        {link.sourceType === 'entity'
                          ? (entities.find((entity) => entity.id === link.sourceId)?.name ?? '实体')
                          : link.sourceType === 'note'
                            ? '打开笔记'
                            : link.sourceType === 'asset'
                              ? '查看素材'
                              : '查看证据'}
                        <small>{link.sourceType}</small>
                      </VectorButton>
                    ))}
                    {selectedEvidence && (
                      <blockquote className="timeline-evidence">
                        {selectedEvidence.quote}
                        <VectorCopy as="small">
                          {selectedEvidence.sourceAssetId ? '素材证据' : '笔记证据'}
                          {selectedEvidence.locator?.page
                            ? ` · 第 ${selectedEvidence.locator.page} 页`
                            : selectedEvidence.locator
                              ? ` · 位置 ${selectedEvidence.locator.start}-${selectedEvidence.locator.end}`
                              : ''}
                        </VectorCopy>
                      </blockquote>
                    )}
                  </VectorCopy>
                )}
              </TimelineCard>
            ))}
          </TimelineCluster>
        ))}
      </VectorCopy>
    </section>
  );
}
