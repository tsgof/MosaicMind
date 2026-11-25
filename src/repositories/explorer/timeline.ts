import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';
import { eventInputSchema, type EventInput, type ExplorerTimelineEvent } from '../../domain/explorer';
import type { SqlClient } from '../sqliteNoteRepository';
import { idSchema, projectSchema, timestampSchema, operationIdSchema, pageOffset } from './validation';
import { commitExplorerOperation } from './commit';

const eventRow = z.object({ id: idSchema, project_id: projectSchema, title: z.string(), event_type: z.string(), occurred_at: timestampSchema, description: z.string().nullable(), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });

const sourceLinkRow = z.object({
  event_id: idSchema,
  source_type: z.enum(['entity', 'note', 'asset', 'evidence']),
  source_id: z.string().min(1).max(200),
});

type SourceLinks = ExplorerTimelineEvent['sourceLinks'];

async function loadSourceLinks(db: SqlClient, eventIds: readonly string[]) {
  const byEvent = new Map<string, SourceLinks>();
  if (!eventIds.length) return byEvent;
  const rows = await db.select<unknown[]>(`SELECT event_id,source_type,source_id FROM timeline_event_links
    WHERE event_id IN (SELECT value FROM json_each($1)) AND deleted_at IS NULL
    ORDER BY event_id,source_type,source_id`, [JSON.stringify(eventIds)]);
  for (const value of rows) {
    const row = sourceLinkRow.parse(value);
    const link = { sourceType: row.source_type, sourceId: row.source_id };
    const links = byEvent.get(row.event_id);
    if (links) links.push(link);
    else byEvent.set(row.event_id, [link]);
  }
  return byEvent;
}

function mapEvent(row: z.infer<typeof eventRow>, sourceLinks: SourceLinks): ExplorerTimelineEvent {
  return { id: row.id, projectId: row.project_id, title: row.title, eventType: row.event_type, occurredAt: row.occurred_at, description: row.description, sourceLinks, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}

export async function createTimelineEvent(db: SqlClient, input: EventInput, operationId = crypto.randomUUID()): Promise<ExplorerTimelineEvent> {
  const parsed = eventInputSchema.parse(input);
  const id = operationIdSchema.parse(operationId);
  const after = { id, title: parsed.title, eventType: parsed.eventType ?? 'event', occurredAt: parsed.occurredAt, description: parsed.description ?? null, sourceLinks: parsed.sourceLinks ?? [] };
  await commitExplorerOperation(db, 'create_event', parsed.projectId, after, id, {}, 'timeline', parsed.projectId);
  return getTimelineEvent(db, parsed.projectId, id);
}

export async function listTimelineEvents(db: SqlClient, projectId: string | null, options: { from?: string; to?: string; entityId?: string; limit?: number; cursor?: string | null } = {}): Promise<{ events: ExplorerTimelineEvent[]; nextCursor: string | null }> {
  const project = projectSchema.parse(projectId);
  const from = options.from === undefined ? null : timestampSchema.parse(options.from);
  const to = options.to === undefined ? null : timestampSchema.parse(options.to);
  const entityId = options.entityId === undefined ? null : idSchema.parse(options.entityId);
  const limit = z.number().int().min(1).max(500).parse(options.limit ?? 100);
  const offset = pageOffset(options.cursor);
  const rows = await db.select<unknown[]>(`SELECT e.* FROM timeline_events e WHERE e.project_id IS $1 AND e.deleted_at IS NULL
      AND ($2 IS NULL OR e.occurred_at >= $2) AND ($3 IS NULL OR e.occurred_at <= $3)
      AND ($4 IS NULL OR EXISTS(SELECT 1 FROM timeline_event_links l WHERE l.event_id=e.id AND l.source_type='entity' AND l.source_id=$4 AND l.deleted_at IS NULL))
      ORDER BY e.occurred_at,e.id LIMIT $5 OFFSET $6`, [project, from, to, entityId, limit + 1, offset]);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).map(value => eventRow.parse(value));
  const links = await loadSourceLinks(db, page.map(row => row.id));
  const events = page.map(row => mapEvent(row, links.get(row.id) ?? []));
  return { events, nextCursor: hasMore ? String(offset + limit) : null };
}

export async function getTimelineEvent(db: SqlClient, projectId: string | null, eventId: string): Promise<ExplorerTimelineEvent> {
  const rows = await db.select<unknown[]>('SELECT * FROM timeline_events WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), idSchema.parse(eventId)]);
  if (!rows[0]) throw new AppError('not_found', '时间线事件不存在或不属于当前项目。');
  const row = eventRow.parse(rows[0]);
  const links = await loadSourceLinks(db, [row.id]);
  return mapEvent(row, links.get(row.id) ?? []);
}

export async function updateTimelineEventDate(db: SqlClient, projectId: string | null, eventId: string, occurredAt: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<ExplorerTimelineEvent> {
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(eventId);
  const date = timestampSchema.parse(occurredAt);
  const revision = z.number().int().positive().parse(expectedRevision);
  const current = await getTimelineEvent(db, project, id);
  if (current.revision !== revision) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
  await commitExplorerOperation(db, 'update_event_date', project, { id, occurredAt: date, expectedRevision: revision }, operationIdSchema.parse(operationId), { id, occurred_at: current.occurredAt, revision: current.revision }, 'timeline', project);
  return getTimelineEvent(db, project, id);
}
