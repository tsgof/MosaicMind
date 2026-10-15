import { z } from 'zod';
import { AppError } from '../infrastructure/errors';
import {
  canvasEdgeInputSchema,
  explorerHistoryEntrySchema,
  canvasInputSchema,
  canvasNodeInputSchema,
  canvasViewportSchema,
  entityInputSchema,
  eventInputSchema,
  graphFiltersSchema,
  nodeLayoutSchema,
  relationInputSchema,
  type CanvasEdgeInput,
  type CanvasInput,
  type CanvasNodeInput,
  type CanvasViewport,
  type EntityInput,
  type EventInput,
  type ExplorerCanvas,
  type ExplorerCanvasEdge,
  type ExplorerCanvasNode,
  type ExplorerEntity,
  type ExplorerHistoryEntry,
  type ExplorerEvidence,
  type ExplorerRelation,
  type ExplorerSource,
  type ExplorerTimelineEvent,
  type GraphFilters,
  type NeighborhoodPage,
  type NodeLayoutInput,
  type MindmapNodeLayout,
  type MindmapNodeLayoutInput,
  type RelationInput,
} from '../domain/explorer';
import type { SqlClient } from './sqliteNoteRepository';

const idSchema = z.string().uuid();
const projectSchema = idSchema.nullable();
const timestampSchema = z.string().refine(value => Number.isFinite(Date.parse(value)));
const entityRow = z.object({ id: idSchema, project_id: projectSchema, name: z.string(), kind: z.string(), description: z.string().nullable(), aliases_json: z.string(), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const relationRow = z.object({ id: idSchema, project_id: projectSchema, source_entity_id: idSchema, target_entity_id: idSchema, kind: z.string(), confidence: z.number().nullable(), ai_inferred: z.union([z.number(), z.boolean()]), user_confirmation: z.enum(['pending', 'confirmed', 'rejected', 'edited', 'undone']), hierarchy: z.union([z.number(), z.boolean()]), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const evidenceRow = z.object({ id: z.string().min(1).max(200), project_id: projectSchema, source_type: z.enum(['note', 'asset']), source_id: z.string().min(1).max(200), source_asset_id: idSchema.nullable(), quote: z.string(), locator: z.string().nullable(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const eventRow = z.object({ id: idSchema, project_id: projectSchema, title: z.string(), event_type: z.string(), occurred_at: timestampSchema, description: z.string().nullable(), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const canvasRow = z.object({ id: idSchema, project_id: projectSchema, name: z.string(), viewport_json: z.string(), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const nodeRow = z.object({ id: idSchema, canvas_id: idSchema, node_type: z.string(), source_type: z.enum(['entity', 'relation', 'note', 'asset', 'event']).nullable(), source_id: idSchema.nullable(), data_json: z.string(), x: z.number(), y: z.number(), width: z.number(), height: z.number(), collapsed: z.union([z.number(), z.boolean()]), color: z.string().nullable(), group_id: idSchema.nullable(), z_index: z.number().int(), layout_state: z.enum(['auto', 'manual', 'locked']), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const edgeRow = z.object({ id: idSchema, canvas_id: idSchema, source_node_id: idSchema, target_node_id: idSchema, relation_id: idSchema.nullable(), edge_kind: z.enum(['relation', 'freeform']), label: z.string().nullable(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const receiptRow = z.object({ operation_type: z.string(), project_id: projectSchema, before_json: z.string(), after_json: z.string(), history_scope_type: z.enum(['project', 'canvas', 'mindmap', 'timeline']).nullable(), history_scope_id: z.string().nullable() });
const historyRow = z.object({ sequence: z.number().int().positive(), operation_id: idSchema, project_id: projectSchema, scope_type: z.enum(['project', 'canvas', 'mindmap', 'timeline']), scope_id: z.string().nullable(), operation_type: z.string(), before_json: z.string(), after_json: z.string(), undone: z.union([z.number(), z.boolean()]), created_at: timestampSchema });
const operationIdSchema = idSchema;
const defaultFilters: GraphFilters = { entityKinds: [], relationKinds: [], minConfidence: null, confirmation: [], sourceTypes: [] };

function mapEntity(value: unknown): ExplorerEntity {
  const row = entityRow.parse(value);
  return { id: row.id, projectId: row.project_id, name: row.name, kind: row.kind, description: row.description, aliases: z.array(z.string()).parse(JSON.parse(row.aliases_json)), revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function mapRelation(value: unknown, evidenceIds: string[]): ExplorerRelation {
  const row = relationRow.parse(value);
  return { id: row.id, projectId: row.project_id, sourceEntityId: row.source_entity_id, targetEntityId: row.target_entity_id, kind: row.kind, confidence: row.confidence, aiInferred: !!row.ai_inferred, confirmation: row.user_confirmation, hierarchy: !!row.hierarchy, evidenceIds, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function mapEvidence(value: unknown): ExplorerEvidence {
  const row = evidenceRow.parse(value);
  let locator: ExplorerEvidence['locator'] = null;
  if (row.locator) {
    try {
      const parsed = z.object({ start: z.number().int().nonnegative(), end: z.number().int().positive(), page: z.number().int().positive().optional(), timestampMs: z.number().int().nonnegative().optional() }).strict().parse(JSON.parse(row.locator) as unknown);
      locator = { start: parsed.start, end: parsed.end, ...(parsed.page !== undefined ? { page: parsed.page } : {}), ...(parsed.timestampMs !== undefined ? { timestampMs: parsed.timestampMs } : {}) };
    }
    catch { throw new AppError('storage', '来源定位数据无法读取，原始证据已保留。'); }
  }
  return { id: row.id, projectId: row.project_id, sourceType: row.source_type, sourceId: row.source_id, sourceAssetId: row.source_asset_id, quote: row.quote, locator, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function mapEvent(value: unknown, sourceLinks: ExplorerTimelineEvent['sourceLinks']): ExplorerTimelineEvent {
  const row = eventRow.parse(value);
  return { id: row.id, projectId: row.project_id, title: row.title, eventType: row.event_type, occurredAt: row.occurred_at, description: row.description, sourceLinks, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function mapCanvas(value: unknown): ExplorerCanvas {
  const row = canvasRow.parse(value);
  let viewport: CanvasViewport;
  try { viewport = canvasViewportSchema.parse(JSON.parse(row.viewport_json) as unknown); }
  catch { throw new AppError('storage', '画布视口数据无法读取，原始记录已保留。'); }
  return { id: row.id, projectId: row.project_id, name: row.name, viewport, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function mapNode(value: unknown): ExplorerCanvasNode | null {
  const row = nodeRow.parse(value);
  if (!row.source_type || !row.source_id) return null;
  return { id: row.id, canvasId: row.canvas_id, nodeType: row.node_type, source: { sourceType: row.source_type, sourceId: row.source_id }, dataJson: row.data_json, x: row.x, y: row.y, width: row.width, height: row.height, collapsed: !!row.collapsed, color: row.color, groupId: row.group_id, zIndex: row.z_index, layoutState: row.layout_state, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function mapEdge(value: unknown): ExplorerCanvasEdge {
  const row = edgeRow.parse(value);
  return { id: row.id, canvasId: row.canvas_id, sourceNodeId: row.source_node_id, targetNodeId: row.target_node_id, relationId: row.relation_id, edgeKind: row.edge_kind, label: row.label, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
function pageOffset(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const offset = Number(cursor);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new AppError('invalid_input', '分页游标无效。');
  return offset;
}

export class ExplorerRepository {
  constructor(private readonly db: SqlClient) {}

  async listEntities(projectId: string | null, query = '', limit = 100): Promise<ExplorerEntity[]> {
    const project = projectSchema.parse(projectId);
    const search = z.string().max(200).parse(query.trim());
    const count = z.number().int().min(1).max(500).parse(limit);
    const rows = await this.db.select<unknown[]>(`SELECT e.* FROM entities e WHERE e.project_id IS $1 AND e.deleted_at IS NULL
      AND ($2='' OR instr(lower(e.name),lower($2))>0 OR instr(lower(e.description),lower($2))>0 OR instr(lower(e.aliases_json),lower($2))>0)
      ORDER BY e.name COLLATE NOCASE,e.id LIMIT $3`, [project, search, count]);
    return rows.map(mapEntity);
  }

  async getEntity(projectId: string | null, entityId: string): Promise<ExplorerEntity> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM entities WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), idSchema.parse(entityId)]);
    if (!rows[0]) throw new AppError('not_found', '实体不存在或不属于当前项目。');
    return mapEntity(rows[0]);
  }

  async listNeighborhood(projectId: string | null, focusEntityId: string, depth: 1 | 2 = 1, filters: GraphFilters = defaultFilters, options: { limit?: number; cursor?: string | null; relationLimit?: number; relationCursor?: string | null; entityIds?: string[] } = {}): Promise<NeighborhoodPage> {
    const project = projectSchema.parse(projectId);
    const focus = idSchema.parse(focusEntityId);
    const parsedDepth = z.union([z.literal(1), z.literal(2)]).parse(depth);
    const parsedFilters = graphFiltersSchema.parse(filters);
    const limit = z.number().int().min(1).max(200).parse(options.limit ?? 100);
    const requestedRelationLimit = z.number().int().min(1).max(500).parse(options.relationLimit ?? 300);
    const relationLimit = Math.min(requestedRelationLimit, Math.max(1, Math.floor((limit - 1) / 2)));
    const offset = pageOffset(options.cursor);
    const relationOffset = pageOffset(options.relationCursor);
    const loadedEntityIds = options.entityIds === undefined ? null : z.array(idSchema).max(500).parse(options.entityIds);
    const filtersJson = JSON.stringify(parsedFilters);
    const projectClause = 'r.project_id IS $1';
    const entityProjectClause = 'e.project_id IS ?';
    const relationFilter = `AND (json_array_length($3,'$.relationKinds')=0 OR r.kind IN (SELECT value FROM json_each($3,'$.relationKinds')))
      AND (json_array_length($3,'$.confirmation')=0 OR r.user_confirmation IN (SELECT value FROM json_each($3,'$.confirmation')))
      AND (json_extract($3,'$.minConfidence') IS NULL OR r.confidence >= json_extract($3,'$.minConfidence'))
      AND (json_array_length($3,'$.sourceTypes')=0 OR EXISTS(SELECT 1 FROM relation_evidence_links rel JOIN evidence ev ON ev.id=rel.evidence_id WHERE rel.relation_id=r.id AND rel.deleted_at IS NULL AND ev.deleted_at IS NULL AND ev.source_type IN (SELECT value FROM json_each($3,'$.sourceTypes'))) OR EXISTS(SELECT 1 FROM evidence ev WHERE ev.source_id=r.source_asset_id AND ev.source_type IN (SELECT value FROM json_each($3,'$.sourceTypes')) AND ev.deleted_at IS NULL))`;
    const focusRows = await this.db.select<unknown[]>(`SELECT * FROM entities e WHERE ${entityProjectClause} AND e.id=? AND e.deleted_at IS NULL`, [project, focus]);
    if (!focusRows[0]) return { entities: [], relations: [], evidence: [], nextCursor: null, nextRelationCursor: null, depth: parsedDepth };
    const reached = new Set<string>([focus]);
    const rows = parsedDepth === 1
      ? await this.db.select<unknown[]>(`SELECT r.* FROM relations r WHERE ${projectClause} AND r.deleted_at IS NULL
          AND (r.source_entity_id=$2 OR r.target_entity_id=$2) ${relationFilter}
          ORDER BY r.id LIMIT $4 OFFSET $5`, [project, focus, filtersJson, relationLimit + 1, relationOffset])
      : await this.db.select<unknown[]>(`WITH RECURSIVE reached(entity_id,depth) AS (
          SELECT $1,0
          UNION
          SELECT CASE WHEN r.source_entity_id=n.entity_id THEN r.target_entity_id ELSE r.source_entity_id END,n.depth+1
          FROM reached n JOIN relations r ON r.project_id IS $2 AND r.deleted_at IS NULL
            AND (r.source_entity_id=n.entity_id OR r.target_entity_id=n.entity_id) ${relationFilter}
          WHERE n.depth<2
        )
        SELECT r.* FROM relations r WHERE r.project_id IS $2 AND r.deleted_at IS NULL ${relationFilter}
          AND EXISTS(SELECT 1 FROM reached n WHERE n.depth<2 AND (r.source_entity_id=n.entity_id OR r.target_entity_id=n.entity_id))
        ORDER BY r.id LIMIT $4 OFFSET $5`, [focus, project, filtersJson, relationLimit + 1, relationOffset]);
    const relationRows = rows.sort((left, right) => relationRow.parse(left).id.localeCompare(relationRow.parse(right).id));
    for (const value of relationRows) {
      const row = relationRow.parse(value);
      reached.add(row.source_entity_id);
      reached.add(row.target_entity_id);
    }
    const pagedRelations = relationRows;
    const hasMoreRelations = pagedRelations.length > relationLimit;
    const visibleRelations = pagedRelations.slice(0, relationLimit);
    const endpointIds = [...new Set(visibleRelations.flatMap(value => { const row = relationRow.parse(value); return [row.source_entity_id, row.target_entity_id]; }))];
    const alreadyLoaded = new Set([...(loadedEntityIds ?? []), focus]);
    const extraEndpointIds = endpointIds.filter(id => !alreadyLoaded.has(id));
    const entityBudget = Math.max(1, limit - extraEndpointIds.length - (endpointIds.includes(focus) ? 0 : 1));
    const reachedJson = JSON.stringify([...reached]);
    const entityRows = await this.db.select<unknown[]>(`SELECT e.* FROM entities e WHERE ${entityProjectClause} AND e.deleted_at IS NULL
      AND e.id IN (SELECT value FROM json_each($2))
      AND (json_array_length($3,'$.entityKinds')=0 OR e.kind IN (SELECT value FROM json_each($3,'$.entityKinds')))
      ORDER BY CASE WHEN e.id=$4 THEN 0 ELSE 1 END,e.name COLLATE NOCASE,e.id LIMIT $5 OFFSET $6`, [project, reachedJson, filtersJson, focus, entityBudget + 1, offset]);
    const hasMoreEntities = entityRows.length > entityBudget;
    const entities = entityRows.slice(0, entityBudget).map(mapEntity);
    const endpointRows = extraEndpointIds.length ? await this.db.select<unknown[]>(`SELECT e.* FROM entities e WHERE ${entityProjectClause} AND e.deleted_at IS NULL
      AND e.id IN (SELECT value FROM json_each($2))
      AND (json_array_length($3,'$.entityKinds')=0 OR e.kind IN (SELECT value FROM json_each($3,'$.entityKinds')))
      ORDER BY e.name COLLATE NOCASE,e.id`, [project, JSON.stringify(extraEndpointIds), filtersJson]) : [];
    const entityById = new Map([...entities, ...endpointRows.map(mapEntity)].map(entity => [entity.id, entity]));
    if (!entityById.has(focus)) { const focusEntity = focusRows[0] ? mapEntity(focusRows[0]) : null; if (focusEntity) entityById.set(focus, focusEntity); }
    const combinedEntities = [...entityById.values()].slice(0, limit);
    const visibleIds = [...new Set([...(loadedEntityIds ?? []), ...combinedEntities.map(item => item.id), focus])];
    const visibleRelationRows = visibleRelations.filter(value => { const row = relationRow.parse(value); return visibleIds.includes(row.source_entity_id) && visibleIds.includes(row.target_entity_id); });
    const relationIds = visibleRelationRows.map(value => relationRow.parse(value).id);
    const nodeIds = combinedEntities.map(item => item.id);
    const evidenceRows = await this.db.select<unknown[]>(`SELECT DISTINCT e.* FROM evidence e WHERE e.deleted_at IS NULL AND e.project_id IS $1 AND (
      e.id IN (SELECT evidence_id FROM entity_evidence_links WHERE deleted_at IS NULL AND entity_id IN (SELECT value FROM json_each($2))) OR
      e.id IN (SELECT evidence_id FROM relation_evidence_links WHERE deleted_at IS NULL AND relation_id IN (SELECT value FROM json_each($3)))
    ) ORDER BY e.id LIMIT 1000`, [project, JSON.stringify(nodeIds), JSON.stringify(relationIds)]);
    const evidence = evidenceRows.map(mapEvidence);
    const evidenceByRelation = new Map<string, string[]>();
    if (relationIds.length) {
      const links = await this.db.select<unknown[]>(`SELECT relation_id,evidence_id FROM relation_evidence_links WHERE deleted_at IS NULL AND relation_id IN (SELECT value FROM json_each($1))`, [JSON.stringify(relationIds)]);
      for (const value of links) {
        const link = z.object({ relation_id: idSchema, evidence_id: z.string().min(1).max(200) }).parse(value);
        evidenceByRelation.set(link.relation_id, [...(evidenceByRelation.get(link.relation_id) ?? []), link.evidence_id]);
      }
    }
    const relationsResult = visibleRelationRows.map(value => { const row = relationRow.parse(value); return mapRelation(value, evidenceByRelation.get(row.id) ?? []); });
    return { entities: combinedEntities, relations: relationsResult, evidence, nextCursor: hasMoreEntities ? String(offset + entityBudget) : null, nextRelationCursor: hasMoreRelations ? String(relationOffset + relationLimit) : null, depth: parsedDepth };
  }

  async listEntityEvidence(projectId: string | null, entityId: string): Promise<ExplorerEvidence[]> {
    const rows = await this.db.select<unknown[]>(`SELECT e.* FROM evidence e JOIN entity_evidence_links l ON l.evidence_id=e.id
      WHERE l.entity_id=$1 AND l.deleted_at IS NULL AND e.project_id IS $2 AND e.deleted_at IS NULL ORDER BY e.created_at,e.id`, [idSchema.parse(entityId), projectSchema.parse(projectId)]);
    return rows.map(mapEvidence);
  }

  async getEvidence(projectId: string | null, evidenceId: string): Promise<ExplorerEvidence> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM evidence WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), z.string().min(1).max(200).parse(evidenceId)]);
    if (!rows[0]) throw new AppError('not_found', '证据不存在或不属于当前项目。');
    return mapEvidence(rows[0]);
  }

  async listRelationEvidence(projectId: string | null, relationId: string): Promise<ExplorerEvidence[]> {
    const rows = await this.db.select<unknown[]>(`SELECT e.* FROM evidence e JOIN relation_evidence_links l ON l.evidence_id=e.id
      WHERE l.relation_id=$1 AND l.deleted_at IS NULL AND e.project_id IS $2 AND e.deleted_at IS NULL ORDER BY e.created_at,e.id`, [idSchema.parse(relationId), projectSchema.parse(projectId)]);
    return rows.map(mapEvidence);
  }

  async listEntityRelations(projectId: string | null, entityId: string): Promise<ExplorerRelation[]> {
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(entityId);
    const rows = await this.db.select<unknown[]>(`SELECT r.* FROM relations r WHERE r.project_id IS $1 AND r.deleted_at IS NULL
      AND (r.source_entity_id=$2 OR r.target_entity_id=$2) AND r.user_confirmation IN ('confirmed','edited') ORDER BY r.id LIMIT 500`, [project, id]);
    const relationIds = rows.map(value => relationRow.parse(value).id);
    const links = relationIds.length ? await this.db.select<unknown[]>('SELECT relation_id,evidence_id FROM relation_evidence_links WHERE deleted_at IS NULL AND relation_id IN (SELECT value FROM json_each($1))', [JSON.stringify(relationIds)]) : [];
    const evidenceMap = new Map<string, string[]>();
    for (const value of links) {
      const link = z.object({ relation_id: idSchema, evidence_id: z.string().min(1).max(200) }).parse(value);
      evidenceMap.set(link.relation_id, [...(evidenceMap.get(link.relation_id) ?? []), link.evidence_id]);
    }
    return rows.map(value => { const row = relationRow.parse(value); return mapRelation(value, evidenceMap.get(row.id) ?? []); });
  }

  async getRelation(projectId: string | null, relationId: string): Promise<ExplorerRelation> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM relations WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), idSchema.parse(relationId)]);
    if (!rows[0]) throw new AppError('not_found', '关系不存在或不属于当前项目。');
    const row = relationRow.parse(rows[0]);
    const evidence = await this.listRelationEvidence(projectId, row.id);
    return mapRelation(rows[0], evidence.map(item => item.id));
  }

  async listEvidenceForSource(projectId: string | null, sourceType: 'note' | 'asset', sourceId: string): Promise<ExplorerEvidence[]> {
    const rows = await this.db.select<unknown[]>(`SELECT * FROM evidence WHERE project_id IS $1 AND deleted_at IS NULL AND
      ((source_type=$2 AND source_id=$3) OR ($2='asset' AND source_asset_id=$3)) ORDER BY created_at,id LIMIT 500`, [projectSchema.parse(projectId), sourceType, z.string().min(1).max(200).parse(sourceId)]);
    return rows.map(mapEvidence);
  }

  async listKnowledgeForSource(projectId: string | null, sourceType: 'note' | 'asset', sourceId: string): Promise<{ entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] }> {
    const project = projectSchema.parse(projectId);
    const source = z.string().min(1).max(200).parse(sourceId);
    const evidence = await this.listEvidenceForSource(project, sourceType, source);
    if (!evidence.length) return { entities: [], relations: [], evidence };
    const evidenceJson = JSON.stringify(evidence.map(item => item.id));
    const entityRows = await this.db.select<unknown[]>(`SELECT DISTINCT e.* FROM entities e JOIN entity_evidence_links l ON l.entity_id=e.id
      WHERE e.project_id IS $1 AND e.deleted_at IS NULL AND l.deleted_at IS NULL AND l.evidence_id IN (SELECT value FROM json_each($2)) ORDER BY e.name,e.id`, [project, evidenceJson]);
    const relationRows = await this.db.select<unknown[]>(`SELECT DISTINCT r.* FROM relations r JOIN relation_evidence_links l ON l.relation_id=r.id
      WHERE r.project_id IS $1 AND r.deleted_at IS NULL AND r.user_confirmation IN ('confirmed','edited') AND l.deleted_at IS NULL AND l.evidence_id IN (SELECT value FROM json_each($2)) ORDER BY r.id`, [project, evidenceJson]);
    const relationIds = relationRows.map(value => relationRow.parse(value).id);
    const links = relationIds.length ? await this.db.select<unknown[]>('SELECT relation_id,evidence_id FROM relation_evidence_links WHERE deleted_at IS NULL AND relation_id IN (SELECT value FROM json_each($1))', [JSON.stringify(relationIds)]) : [];
    const evidenceMap = new Map<string, string[]>();
    for (const value of links) { const link = z.object({ relation_id: idSchema, evidence_id: z.string().min(1).max(200) }).parse(value); evidenceMap.set(link.relation_id, [...(evidenceMap.get(link.relation_id) ?? []), link.evidence_id]); }
    return { entities: entityRows.map(mapEntity), relations: relationRows.map(value => { const row = relationRow.parse(value); return mapRelation(value, evidenceMap.get(row.id) ?? []); }), evidence };
  }

  async createEntity(input: EntityInput, operationId = crypto.randomUUID(), historyScope: 'project' | 'mindmap' = 'project'): Promise<ExplorerEntity> {
    const parsed = entityInputSchema.parse(input);
    const id = operationIdSchema.parse(operationId);
    const after = { id, name: parsed.name, kind: parsed.kind, description: parsed.description ?? null, aliases: parsed.aliases ?? [], evidenceIds: parsed.evidenceIds ?? [] };
    await this.commit('create_entity', parsed.projectId, after, id, {}, historyScope, parsed.projectId);
    return this.getEntity(parsed.projectId, id);
  }

  async createMindmapNode(projectId: string | null, parentEntityId: string, name: string, operationId = crypto.randomUUID(), historyScope: 'mindmap' = 'mindmap'): Promise<{ entity: ExplorerEntity; relation: ExplorerRelation }> {
    const project = projectSchema.parse(projectId);
    const parent = idSchema.parse(parentEntityId);
    const label = z.string().trim().min(1).max(200).parse(name);
    const id = operationIdSchema.parse(operationId);
    const relationId = crypto.randomUUID();
    const after = { id, name: label, kind: '概念', description: null, aliases: [], evidenceIds: [], parentEntityId: parent, relationId, relationKind: '层级', hierarchy: true };
    await this.commit('create_mindmap_node', project, after, id, {}, historyScope, project);
    const entity = await this.getEntity(project, id);
    const relations = await this.listEntityRelations(project, id);
    const relation = relations.find(item => item.id === relationId);
    if (!relation) throw new AppError('storage', '层级关系写入后无法读取。');
    return { entity, relation };
  }

  async createMindmapSibling(projectId: string | null, siblingEntityId: string, name: string): Promise<{ entity: ExplorerEntity; relation: ExplorerRelation | null }> {
    const project = projectSchema.parse(projectId);
    const sibling = idSchema.parse(siblingEntityId);
    const parentRows = await this.db.select<unknown[]>(`SELECT r.source_entity_id FROM relations r JOIN entities e ON e.id=r.target_entity_id
      WHERE r.project_id IS $1 AND r.target_entity_id=$2 AND r.hierarchy=1 AND r.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY r.created_at LIMIT 1`, [project, sibling]);
    const parent = parentRows[0] ? z.object({ source_entity_id: idSchema }).parse(parentRows[0]).source_entity_id : null;
    if (!parent) return { entity: await this.createEntity({ projectId: project, name, kind: '概念' }), relation: null };
    const result = await this.createMindmapNode(project, parent, name);
    return result;
  }

  async listMindmapLayouts(projectId: string | null, entityIds: string[]): Promise<MindmapNodeLayout[]> {
    const project = projectSchema.parse(projectId);
    const ids = z.array(idSchema).max(5000).parse(entityIds);
    if (!ids.length) return [];
    const rows = await this.db.select<unknown[]>(`SELECT l.entity_id,l.x,l.y,l.layout_state,l.revision FROM mindmap_node_layouts l
      JOIN entities e ON e.id=l.entity_id WHERE e.project_id IS $1 AND e.deleted_at IS NULL AND l.entity_id IN (${ids.map((_, index) => `$${index + 2}`).join(',')})`, [project, ...ids]);
    return rows.map(value => {
      const row = z.object({ entity_id: idSchema, x: z.number(), y: z.number(), layout_state: z.enum(['auto', 'manual', 'locked']), revision: z.number().int().positive() }).parse(value);
      return { entityId: row.entity_id, x: row.x, y: row.y, layoutState: row.layout_state, revision: row.revision };
    });
  }

  async saveMindmapLayouts(projectId: string | null, layouts: MindmapNodeLayoutInput[], mode: 'manual' | 'auto', operationId = crypto.randomUUID()): Promise<MindmapNodeLayout[]> {
    const project = projectSchema.parse(projectId);
    const parsed = z.array(z.object({ entityId: idSchema, x: z.number().finite(), y: z.number().finite(), layoutState: z.enum(['auto', 'manual', 'locked']), revision: z.number().int().positive() }).strict()).max(5000).parse(layouts);
    if (!parsed.length) return [];
    const id = operationIdSchema.parse(operationId);
    const before = await this.listMindmapLayouts(project, parsed.map(layout => layout.entityId));
    await this.commit('save_mindmap_layout', project, { layouts: parsed, mode }, id, { layouts: before }, 'mindmap', project);
    return this.listMindmapLayouts(project, parsed.map(layout => layout.entityId));
  }

  async renameEntity(projectId: string | null, entityId: string, name: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<ExplorerEntity> {
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(entityId);
    const parsedName = z.string().trim().min(1).max(200).parse(name);
    const expected = z.number().int().positive().parse(expectedRevision);
    const current = await this.getEntity(project, id);
    if (current.revision !== expected) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
    await this.commit('rename_entity', project, { id, name: parsedName, expectedRevision: expected }, operationIdSchema.parse(operationId), { id, name: current.name, revision: current.revision }, 'mindmap', project);
    return this.getEntity(project, id);
  }

  async deleteEntity(projectId: string | null, entityId: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<void> {
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(entityId);
    const expected = z.number().int().positive().parse(expectedRevision);
    const current = await this.getEntity(project, id);
    if (current.revision !== expected) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
    const relationRows = await this.db.select<unknown[]>(`SELECT r.* FROM relations r WHERE r.project_id IS $1 AND r.deleted_at IS NULL
      AND (r.source_entity_id=$2 OR r.target_entity_id=$2) ORDER BY r.id LIMIT 5001`, [project, id]);
    if (relationRows.length > 5000) throw new AppError('invalid_input', '该实体关联的关系超过历史快照上限，未执行删除。');
    const relations = relationRows.map(value => mapRelation(value, []));
    await this.commit('delete_entity', project, { id, expectedRevision: expected }, operationIdSchema.parse(operationId), { entity: current, relations }, 'mindmap', project);
  }

  async createRelation(input: RelationInput, operationId = crypto.randomUUID(), historyScope: 'project' | 'mindmap' = 'project'): Promise<ExplorerRelation> {
    const parsed = relationInputSchema.parse(input);
    const id = operationIdSchema.parse(operationId);
    const after = { id, sourceEntityId: parsed.sourceEntityId, targetEntityId: parsed.targetEntityId, kind: parsed.kind, confidence: parsed.confidence ?? null, aiInferred: parsed.aiInferred ?? false, confirmation: parsed.confirmation ?? 'confirmed', hierarchy: parsed.hierarchy ?? false, evidenceIds: parsed.evidenceIds ?? [] };
    await this.commit('create_relation', parsed.projectId, after, id, {}, historyScope, parsed.projectId);
    const rows = await this.db.select<unknown[]>('SELECT * FROM relations WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [id, parsed.projectId]);
    if (!rows[0]) throw new AppError('storage', '关系写入后无法读取。');
    const evidence = await this.listRelationEvidence(parsed.projectId, id);
    return mapRelation(rows[0], evidence.map(item => item.id));
  }

  async deleteRelation(projectId: string | null, relationId: string, expectedRevision: number, operationId = crypto.randomUUID(), historyScope: 'project' | 'mindmap' = 'project'): Promise<void> {
    const project = projectSchema.parse(projectId);
    const relation = await this.getRelation(project, idSchema.parse(relationId));
    const revision = z.number().int().positive().parse(expectedRevision);
    if (relation.revision !== revision) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
    await this.commit('delete_relation', project, { id: relation.id, expectedRevision: revision }, operationIdSchema.parse(operationId), relation, historyScope, project);
  }

  async createTimelineEvent(input: EventInput, operationId = crypto.randomUUID()): Promise<ExplorerTimelineEvent> {
    const parsed = eventInputSchema.parse(input);
    const id = operationIdSchema.parse(operationId);
    const after = { id, title: parsed.title, eventType: parsed.eventType ?? 'event', occurredAt: parsed.occurredAt, description: parsed.description ?? null, sourceLinks: parsed.sourceLinks ?? [] };
    await this.commit('create_event', parsed.projectId, after, id, {}, 'timeline', parsed.projectId);
    return this.getTimelineEvent(parsed.projectId, id);
  }

  async listTimelineEvents(projectId: string | null, options: { from?: string; to?: string; entityId?: string; limit?: number; cursor?: string | null } = {}): Promise<{ events: ExplorerTimelineEvent[]; nextCursor: string | null }> {
    const project = projectSchema.parse(projectId);
    const from = options.from === undefined ? null : timestampSchema.parse(options.from);
    const to = options.to === undefined ? null : timestampSchema.parse(options.to);
    const entityId = options.entityId === undefined ? null : idSchema.parse(options.entityId);
    const limit = z.number().int().min(1).max(500).parse(options.limit ?? 100);
    const offset = pageOffset(options.cursor);
    const rows = await this.db.select<unknown[]>(`SELECT e.* FROM timeline_events e WHERE e.project_id IS $1 AND e.deleted_at IS NULL
      AND ($2 IS NULL OR e.occurred_at >= $2) AND ($3 IS NULL OR e.occurred_at <= $3)
      AND ($4 IS NULL OR EXISTS(SELECT 1 FROM timeline_event_links l WHERE l.event_id=e.id AND l.source_type='entity' AND l.source_id=$4 AND l.deleted_at IS NULL))
      ORDER BY e.occurred_at,e.id LIMIT $5 OFFSET $6`, [project, from, to, entityId, limit + 1, offset]);
    const hasMore = rows.length > limit;
    const events = await Promise.all(rows.slice(0, limit).map(async value => {
      const row = eventRow.parse(value);
      const links = await this.db.select<unknown[]>(`SELECT source_type,source_id FROM timeline_event_links WHERE event_id=$1 AND deleted_at IS NULL ORDER BY source_type,source_id`, [row.id]);
      return mapEvent(value, links.map(item => { const link = z.object({ source_type: z.enum(['entity', 'note', 'asset', 'evidence']), source_id: z.string().min(1).max(200) }).parse(item); return { sourceType: link.source_type, sourceId: link.source_id }; }));
    }));
    return { events, nextCursor: hasMore ? String(offset + limit) : null };
  }

  async getTimelineEvent(projectId: string | null, eventId: string): Promise<ExplorerTimelineEvent> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM timeline_events WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), idSchema.parse(eventId)]);
    if (!rows[0]) throw new AppError('not_found', '时间线事件不存在或不属于当前项目。');
    const row = eventRow.parse(rows[0]);
    const links = await this.db.select<unknown[]>('SELECT source_type,source_id FROM timeline_event_links WHERE event_id=$1 AND deleted_at IS NULL', [row.id]);
    return mapEvent(rows[0], links.map(item => { const link = z.object({ source_type: z.enum(['entity', 'note', 'asset', 'evidence']), source_id: z.string().min(1).max(200) }).parse(item); return { sourceType: link.source_type, sourceId: link.source_id }; }));
  }

  async updateTimelineEventDate(projectId: string | null, eventId: string, occurredAt: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<ExplorerTimelineEvent> {
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(eventId);
    const date = timestampSchema.parse(occurredAt);
    const revision = z.number().int().positive().parse(expectedRevision);
    const current = await this.getTimelineEvent(project, id);
    if (current.revision !== revision) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
    await this.commit('update_event_date', project, { id, occurredAt: date, expectedRevision: revision }, operationIdSchema.parse(operationId), { id, occurred_at: current.occurredAt, revision: current.revision }, 'timeline', project);
    return this.getTimelineEvent(project, id);
  }

  async listCanvasSources(projectId: string | null, limit = 500): Promise<ExplorerSource[]> {
    const project = projectSchema.parse(projectId);
    const page = z.number().int().min(1).max(2000).parse(limit);
    const rows = await this.db.select<unknown[]>(`SELECT source_type,source_id,title,subtitle FROM (
      SELECT 'entity' AS source_type,id AS source_id,name AS title,kind AS subtitle,updated_at FROM entities WHERE project_id IS $1 AND deleted_at IS NULL
      UNION ALL SELECT 'relation',r.id,r.kind,source.name || ' → ' || target.name,r.updated_at FROM relations r JOIN entities source ON source.id=r.source_entity_id JOIN entities target ON target.id=r.target_entity_id WHERE r.project_id IS $1 AND r.deleted_at IS NULL
      UNION ALL SELECT 'note',id,title,'笔记',updated_at FROM notes WHERE project_id IS $1 AND deleted_at IS NULL
      UNION ALL SELECT 'asset',id,original_file_name,kind,imported_at FROM asset_records WHERE project_id IS $1 AND deleted_at IS NULL
      UNION ALL SELECT 'event',id,title,event_type,updated_at FROM timeline_events WHERE project_id IS $1 AND deleted_at IS NULL
      UNION ALL SELECT 'evidence',id,substr(quote,1,120),source_type,updated_at FROM evidence WHERE project_id IS $1 AND deleted_at IS NULL
    ) ORDER BY updated_at DESC,source_type,source_id LIMIT $2`, [project, page]);
    return rows.map(value => {
      const row = z.object({ source_type: z.enum(['entity', 'relation', 'note', 'asset', 'event', 'evidence']), source_id: z.string().min(1), title: z.string(), subtitle: z.string() }).parse(value);
      return { sourceType: row.source_type, sourceId: row.source_id, title: row.title, subtitle: row.subtitle };
    });
  }

  async createCanvas(input: CanvasInput, operationId = crypto.randomUUID()): Promise<ExplorerCanvas> {
    const parsed = canvasInputSchema.parse(input);
    const id = operationIdSchema.parse(operationId);
    const after = { id, name: parsed.name, viewport: parsed.viewport ?? { x: 0, y: 0, zoom: 1 } };
    await this.commit('create_canvas', parsed.projectId, after, id, {}, 'canvas', id);
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvases WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [id, parsed.projectId]);
    if (!rows[0]) throw new AppError('storage', '画布创建后无法读取。');
    return mapCanvas(rows[0]);
  }

  async listCanvases(projectId: string | null): Promise<ExplorerCanvas[]> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvases WHERE project_id IS $1 AND deleted_at IS NULL ORDER BY updated_at DESC,id', [projectSchema.parse(projectId)]);
    return rows.map(mapCanvas);
  }

  async createCanvasNode(input: CanvasNodeInput, projectId: string | null, operationId = crypto.randomUUID()): Promise<ExplorerCanvasNode> {
    const parsed = canvasNodeInputSchema.parse(input);
    const project = projectSchema.parse(projectId);
    const id = operationIdSchema.parse(operationId);
    const after = { id, canvasId: parsed.canvasId, nodeType: parsed.nodeType, sourceType: parsed.source.sourceType, sourceId: parsed.source.sourceId, dataJson: parsed.dataJson, x: parsed.x, y: parsed.y, width: parsed.width ?? 220, height: parsed.height ?? 96, collapsed: parsed.collapsed ?? false, color: parsed.color ?? null, groupId: parsed.groupId ?? null, zIndex: parsed.zIndex ?? 0, layoutState: parsed.layoutState ?? 'auto' };
    await this.commit('create_canvas_node', project, after, id, {}, 'canvas', parsed.canvasId);
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_nodes WHERE id=$1 AND deleted_at IS NULL', [id]);
    const node = rows[0] ? mapNode(rows[0]) : null;
    if (!node) throw new AppError('storage', '画布节点写入后无法读取其来源。');
    return node;
  }

  async listCanvasNodes(canvasId: string): Promise<ExplorerCanvasNode[]> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_nodes WHERE canvas_id=$1 AND deleted_at IS NULL AND source_type IS NOT NULL AND source_id IS NOT NULL ORDER BY z_index,id', [idSchema.parse(canvasId)]);
    return rows.map(mapNode).filter((node): node is ExplorerCanvasNode => node !== null);
  }

  async createCanvasEdge(input: CanvasEdgeInput, projectId: string | null, operationId = crypto.randomUUID()): Promise<ExplorerCanvasEdge> {
    const parsed = canvasEdgeInputSchema.parse(input);
    const project = projectSchema.parse(projectId);
    const id = operationIdSchema.parse(operationId);
    const after = { id, canvasId: parsed.canvasId, sourceNodeId: parsed.sourceNodeId, targetNodeId: parsed.targetNodeId, relationId: parsed.relationId ?? null, label: parsed.label ?? null };
    await this.commit('create_canvas_edge', project, after, id, {}, 'canvas', parsed.canvasId);
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_edges WHERE id=$1 AND deleted_at IS NULL', [id]);
    if (!rows[0]) throw new AppError('storage', '画布连接写入后无法读取。');
    return mapEdge(rows[0]);
  }

  async listCanvasEdges(canvasId: string): Promise<ExplorerCanvasEdge[]> {
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_edges WHERE canvas_id=$1 AND deleted_at IS NULL ORDER BY id', [idSchema.parse(canvasId)]);
    return rows.map(mapEdge);
  }

  async deleteCanvasNode(canvasId: string, projectId: string | null, nodeId: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<void> {
    const canvas = idSchema.parse(canvasId);
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(nodeId);
    const revision = z.number().int().positive().parse(expectedRevision);
    const node = (await this.listCanvasNodes(canvas)).find(item => item.id === id);
    if (!node || node.revision !== revision) throw new AppError('conflict', '画布节点已发生变化，请刷新后重试。');
    const edges = (await this.listCanvasEdges(canvas)).filter(edge => edge.sourceNodeId === id || edge.targetNodeId === id);
    await this.commit('delete_canvas_node', project, { id, canvasId: canvas, expectedRevision: revision }, operationIdSchema.parse(operationId), { node, edges }, 'canvas', canvas);
  }

  async deleteCanvasEdge(canvasId: string, projectId: string | null, edgeId: string, operationId = crypto.randomUUID()): Promise<void> {
    const canvas = idSchema.parse(canvasId);
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(edgeId);
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_edges WHERE id=$1 AND canvas_id=$2', [id, canvas]);
    if (!rows[0]) throw new AppError('not_found', '画布连接不存在。');
    const edge = mapEdge(rows[0]);
    await this.commit('delete_canvas_edge', project, { id, canvasId: canvas }, operationIdSchema.parse(operationId), edge, 'canvas', canvas);
  }

  async restoreCanvasNode(canvasId: string, projectId: string | null, nodeId: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<ExplorerCanvasNode> {
    const canvas = idSchema.parse(canvasId);
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(nodeId);
    const revision = z.number().int().positive().parse(expectedRevision);
    await this.commit('restore_canvas_node', project, { id, canvasId: canvas, expectedRevision: revision }, operationIdSchema.parse(operationId));
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_nodes WHERE id=$1 AND deleted_at IS NULL', [id]);
    const restored = rows[0] ? mapNode(rows[0]) : null;
    if (!restored) throw new AppError('storage', '画布节点恢复后无法读取。');
    return restored;
  }

  async restoreCanvasEdge(canvasId: string, projectId: string | null, edgeId: string, operationId = crypto.randomUUID()): Promise<ExplorerCanvasEdge> {
    const canvas = idSchema.parse(canvasId);
    const project = projectSchema.parse(projectId);
    const id = idSchema.parse(edgeId);
    await this.commit('restore_canvas_edge', project, { id, canvasId: canvas }, operationIdSchema.parse(operationId));
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvas_edges WHERE id=$1 AND deleted_at IS NULL', [id]);
    if (!rows[0]) throw new AppError('storage', '画布连接恢复后无法读取。');
    return mapEdge(rows[0]);
  }

  async saveCanvasLayout(canvasId: string, projectId: string | null, expectedRevision: number, viewport: CanvasViewport, layouts: NodeLayoutInput[], mode: 'manual' | 'auto', operationId = crypto.randomUUID()): Promise<ExplorerCanvas> {
    const canvas = idSchema.parse(canvasId);
    const project = projectSchema.parse(projectId);
    const expected = z.number().int().positive().parse(expectedRevision);
    const parsedViewport = canvasViewportSchema.parse(viewport);
    const parsedLayouts = z.array(nodeLayoutSchema).max(5000).parse(layouts);
    const after = { canvasId: canvas, expectedRevision: expected, viewport: parsedViewport, layouts: parsedLayouts, mode };
    const canvasRows = await this.db.select<unknown[]>('SELECT viewport_json FROM canvases WHERE id=$1 AND project_id IS $2 AND revision=$3 AND deleted_at IS NULL', [canvas, project, expected]);
    if (!canvasRows[0]) throw new AppError('conflict', '画布已发生变化，请刷新后重试。');
    const priorViewport = canvasViewportSchema.parse(JSON.parse(z.object({ viewport_json: z.string() }).parse(canvasRows[0]).viewport_json) as unknown);
    const currentNodes = new Map((await this.listCanvasNodes(canvas)).map(node => [node.id, node]));
    const beforeLayouts = parsedLayouts.map(layout => {
      const node = currentNodes.get(layout.id);
      if (!node || node.revision !== layout.revision) throw new AppError('conflict', '画布节点已发生变化，请刷新后重试。');
      return { ...layout, x: node.x, y: node.y, width: node.width, height: node.height, collapsed: node.collapsed, color: node.color, groupId: node.groupId, zIndex: node.zIndex, layoutState: node.layoutState, revision: node.revision };
    });
    await this.commit('save_canvas_layout', project, after, operationIdSchema.parse(operationId), { ...after, viewport: priorViewport, layouts: beforeLayouts }, 'canvas', canvas);
    const rows = await this.db.select<unknown[]>('SELECT * FROM canvases WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [canvas, project]);
    if (!rows[0]) throw new AppError('not_found', '画布不存在或不属于当前项目。');
    return mapCanvas(rows[0]);
  }

  async listHistory(projectId: string | null, scopeType: 'project' | 'canvas' | 'mindmap' | 'timeline', scopeId: string | null, direction?: 'undo' | 'redo'): Promise<ExplorerHistoryEntry[]> {
    const project = projectSchema.parse(projectId);
    const type = z.enum(['project', 'canvas', 'mindmap', 'timeline']).parse(scopeType);
    const scope = scopeId === null ? null : z.string().min(1).max(200).parse(scopeId);
    const rows = await this.db.select<unknown[]>(`SELECT sequence,operation_id,project_id,scope_type,scope_id,operation_type,before_json,after_json,undone,created_at
      FROM explorer_history WHERE project_id IS $1 AND scope_type=$2 AND scope_id IS $3
      AND ($4 IS NULL OR undone=CASE $4 WHEN 'redo' THEN 1 ELSE 0 END)
      ORDER BY sequence ${direction === 'redo' ? 'ASC' : 'DESC'} LIMIT 100`, [project, type, scope, direction ?? null]);
    return rows.map(value => {
      const row = historyRow.parse(value);
      const object = z.record(z.string(), z.unknown());
      return explorerHistoryEntrySchema.parse({ sequence: row.sequence, operationId: row.operation_id, projectId: row.project_id, scopeType: row.scope_type, scopeId: row.scope_id, operationType: row.operation_type, before: object.parse(JSON.parse(row.before_json) as unknown), after: object.parse(JSON.parse(row.after_json) as unknown), undone: !!row.undone, createdAt: row.created_at });
    });
  }

  async applyHistory(projectId: string | null, scopeType: 'project' | 'canvas' | 'mindmap' | 'timeline', scopeId: string | null, direction: 'undo' | 'redo', operationId = crypto.randomUUID()): Promise<ExplorerHistoryEntry> {
    const entry = (await this.listHistory(projectId, scopeType, scopeId, direction))[0];
    if (!entry) throw new AppError('not_found', direction === 'undo' ? '没有可撤销的已提交操作。' : '没有可重做的操作。');
    await this.commit('apply_history', projectId, { commandId: entry.operationId, scopeType, scopeId, direction }, operationIdSchema.parse(operationId));
    return entry;
  }

  private async commit(operationType: string, projectId: string | null, after: unknown, operationId: string, before: unknown = {}, scopeType?: 'project' | 'canvas' | 'mindmap' | 'timeline', scopeId?: string | null): Promise<void> {
    const project = projectSchema.parse(projectId);
    const beforeJson = JSON.stringify(before);
    const afterJson = JSON.stringify(after);
    try {
      await this.db.execute('INSERT INTO explorer_operations(operation_id,project_id,operation_type,before_json,after_json,history_scope_type,history_scope_id) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(operation_id) DO NOTHING', [operationId, project, operationType, beforeJson, afterJson, scopeType ?? null, scopeId ?? null]);
    } catch (error) {
      const message = String(error);
      if (message.includes('explorer_canvas_conflict') || message.includes('explorer_layout_conflict') || message.includes('explorer_mindmap_layout_conflict') || message.includes('explorer_revision_conflict') || message.includes('explorer_history_conflict')) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。', error);
      if (message.includes('explorer_endpoint_missing') || message.includes('explorer_source_missing') || message.includes('explorer_canvas_endpoint_missing') || message.includes('explorer_relation_mismatch') || message.includes('explorer_evidence_missing') || message.includes('explorer_canvas_missing')) throw new AppError('invalid_input', '知识对象、来源或画布关联无效；未写入变更。', error);
      if (message.includes('explorer_id_exists')) throw new AppError('conflict', '对象 ID 已存在，请刷新后重试。', error);
      throw new AppError('storage', '知识探索数据写入失败；已有笔记和素材未受影响。', error);
    }
    const rows = await this.db.select<unknown[]>('SELECT operation_type,project_id,before_json,after_json,history_scope_type,history_scope_id FROM explorer_operations WHERE operation_id=$1', [operationId]);
    const receipt = receiptRow.parse(rows[0]);
    if (receipt.operation_type !== operationType || receipt.project_id !== project || receipt.before_json !== beforeJson || receipt.after_json !== afterJson || receipt.history_scope_type !== (scopeType ?? null) || receipt.history_scope_id !== (scopeId ?? null)) throw new AppError('invalid_input', '操作 ID 已用于不同内容，未重复应用。');
  }
}

export type { GraphFilters, NeighborhoodPage, NodeLayoutInput, RelationInput } from '../domain/explorer';
