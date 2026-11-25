import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';
import { graphFiltersSchema, type ExplorerEntity, type ExplorerEvidence, type ExplorerRelation, type GraphFilters, type NeighborhoodPage } from '../../domain/explorer';
import type { SqlClient } from '../sqliteNoteRepository';
import { idSchema, projectSchema, timestampSchema, pageOffset } from './validation';

const entityRow = z.object({ id: idSchema, project_id: projectSchema, name: z.string(), kind: z.string(), description: z.string().nullable(), aliases_json: z.string(), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
export const relationRow = z.object({ id: idSchema, project_id: projectSchema, source_entity_id: idSchema, target_entity_id: idSchema, kind: z.string(), confidence: z.number().nullable(), ai_inferred: z.union([z.number(), z.boolean()]), user_confirmation: z.enum(['pending', 'confirmed', 'rejected', 'edited', 'undone']), hierarchy: z.union([z.number(), z.boolean()]), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const evidenceRow = z.object({ id: z.string().min(1).max(200), project_id: projectSchema, source_type: z.enum(['note', 'asset']), source_id: z.string().min(1).max(200), source_asset_id: idSchema.nullable(), quote: z.string(), locator: z.string().nullable(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const defaultFilters: GraphFilters = { entityKinds: [], relationKinds: [], minConfidence: null, confirmation: [], sourceTypes: [] };

function mapEntity(value: unknown): ExplorerEntity {
  const row = entityRow.parse(value);
  return { id: row.id, projectId: row.project_id, name: row.name, kind: row.kind, description: row.description, aliases: z.array(z.string()).parse(JSON.parse(row.aliases_json)), revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at };
}
export function mapRelation(value: unknown, evidenceIds: string[]): ExplorerRelation {
  return mapParsedRelation(relationRow.parse(value), evidenceIds);
}

function mapParsedRelation(row: z.infer<typeof relationRow>, evidenceIds: string[]): ExplorerRelation {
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

export async function listEntities(db: SqlClient, projectId: string | null, query = '', limit = 100): Promise<ExplorerEntity[]> {
  const project = projectSchema.parse(projectId);
  const search = z.string().max(200).parse(query.trim());
  const count = z.number().int().min(1).max(500).parse(limit);
  const rows = await db.select<unknown[]>(`SELECT e.* FROM entities e WHERE e.project_id IS $1 AND e.deleted_at IS NULL
      AND ($2='' OR instr(lower(e.name),lower($2))>0 OR instr(lower(e.description),lower($2))>0 OR instr(lower(e.aliases_json),lower($2))>0)
      ORDER BY e.name COLLATE NOCASE,e.id LIMIT $3`, [project, search, count]);
  return rows.map(mapEntity);
}

export async function getEntity(db: SqlClient, projectId: string | null, entityId: string): Promise<ExplorerEntity> {
  const rows = await db.select<unknown[]>('SELECT * FROM entities WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), idSchema.parse(entityId)]);
  if (!rows[0]) throw new AppError('not_found', '实体不存在或不属于当前项目。');
  return mapEntity(rows[0]);
}

export async function listNeighborhood(db: SqlClient, projectId: string | null, focusEntityId: string, depth: 1 | 2 = 1, filters: GraphFilters = defaultFilters, options: { limit?: number; cursor?: string | null; relationLimit?: number; relationCursor?: string | null; entityIds?: string[] } = {}): Promise<NeighborhoodPage> {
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
  const focusRows = await db.select<unknown[]>(`SELECT * FROM entities e WHERE ${entityProjectClause} AND e.id=? AND e.deleted_at IS NULL`, [project, focus]);
  if (!focusRows[0]) return { entities: [], relations: [], evidence: [], nextCursor: null, nextRelationCursor: null, depth: parsedDepth };
  const reached = new Set<string>([focus]);
  const rows = parsedDepth === 1
    ? await db.select<unknown[]>(`SELECT r.* FROM relations r WHERE ${projectClause} AND r.deleted_at IS NULL
          AND (r.source_entity_id=$2 OR r.target_entity_id=$2) ${relationFilter}
          ORDER BY r.id LIMIT $4 OFFSET $5`, [project, focus, filtersJson, relationLimit + 1, relationOffset])
    : await db.select<unknown[]>(`WITH RECURSIVE reached(entity_id,depth) AS (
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
  const entityRows = await db.select<unknown[]>(`SELECT e.* FROM entities e WHERE ${entityProjectClause} AND e.deleted_at IS NULL
      AND e.id IN (SELECT value FROM json_each($2))
      AND (json_array_length($3,'$.entityKinds')=0 OR e.kind IN (SELECT value FROM json_each($3,'$.entityKinds')))
      ORDER BY CASE WHEN e.id=$4 THEN 0 ELSE 1 END,e.name COLLATE NOCASE,e.id LIMIT $5 OFFSET $6`, [project, reachedJson, filtersJson, focus, entityBudget + 1, offset]);
  const hasMoreEntities = entityRows.length > entityBudget;
  const entities = entityRows.slice(0, entityBudget).map(mapEntity);
  const endpointRows = extraEndpointIds.length ? await db.select<unknown[]>(`SELECT e.* FROM entities e WHERE ${entityProjectClause} AND e.deleted_at IS NULL
      AND e.id IN (SELECT value FROM json_each($2))
      AND (json_array_length($3,'$.entityKinds')=0 OR e.kind IN (SELECT value FROM json_each($3,'$.entityKinds')))
      ORDER BY e.name COLLATE NOCASE,e.id`, [project, JSON.stringify(extraEndpointIds), filtersJson]) : [];
  const entityById = new Map([...entities, ...endpointRows.map(mapEntity)].map(entity => [entity.id, entity]));
  if (!entityById.has(focus)) { const focusEntity = focusRows[0] ? mapEntity(focusRows[0]) : null; if (focusEntity) entityById.set(focus, focusEntity); }
  const combinedEntities = [...entityById.values()].slice(0, limit);
  const visibleIds = [...new Set([...(loadedEntityIds ?? []), ...combinedEntities.map(item => item.id), focus])];
  const visibleRelationRows = visibleRelations.map(value => relationRow.parse(value)).filter(row =>
    visibleIds.includes(row.source_entity_id) && visibleIds.includes(row.target_entity_id));
  const relationIds = visibleRelationRows.map(row => row.id);
  const nodeIds = combinedEntities.map(item => item.id);
  const evidenceRows = await db.select<unknown[]>(`SELECT DISTINCT e.* FROM evidence e WHERE e.deleted_at IS NULL AND e.project_id IS $1 AND (
      e.id IN (SELECT evidence_id FROM entity_evidence_links WHERE deleted_at IS NULL AND entity_id IN (SELECT value FROM json_each($2))) OR
      e.id IN (SELECT evidence_id FROM relation_evidence_links WHERE deleted_at IS NULL AND relation_id IN (SELECT value FROM json_each($3)))
    ) ORDER BY e.id LIMIT 1000`, [project, JSON.stringify(nodeIds), JSON.stringify(relationIds)]);
  const evidence = evidenceRows.map(mapEvidence);
  const relationsResult = await projectRelationRows(db, visibleRelationRows);
  return { entities: combinedEntities, relations: relationsResult, evidence, nextCursor: hasMoreEntities ? String(offset + entityBudget) : null, nextRelationCursor: hasMoreRelations ? String(relationOffset + relationLimit) : null, depth: parsedDepth };
}

export async function listEntityEvidence(db: SqlClient, projectId: string | null, entityId: string): Promise<ExplorerEvidence[]> {
  const rows = await db.select<unknown[]>(`SELECT e.* FROM evidence e JOIN entity_evidence_links l ON l.evidence_id=e.id
      WHERE l.entity_id=$1 AND l.deleted_at IS NULL AND e.project_id IS $2 AND e.deleted_at IS NULL ORDER BY e.created_at,e.id`, [idSchema.parse(entityId), projectSchema.parse(projectId)]);
  return rows.map(mapEvidence);
}

export async function getEvidence(db: SqlClient, projectId: string | null, evidenceId: string): Promise<ExplorerEvidence> {
  const rows = await db.select<unknown[]>('SELECT * FROM evidence WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), z.string().min(1).max(200).parse(evidenceId)]);
  if (!rows[0]) throw new AppError('not_found', '证据不存在或不属于当前项目。');
  return mapEvidence(rows[0]);
}

export async function listRelationEvidence(db: SqlClient, projectId: string | null, relationId: string): Promise<ExplorerEvidence[]> {
  const rows = await db.select<unknown[]>(`SELECT e.* FROM evidence e JOIN relation_evidence_links l ON l.evidence_id=e.id
      WHERE l.relation_id=$1 AND l.deleted_at IS NULL AND e.project_id IS $2 AND e.deleted_at IS NULL ORDER BY e.created_at,e.id`, [idSchema.parse(relationId), projectSchema.parse(projectId)]);
  return rows.map(mapEvidence);
}

export async function listEntityRelations(db: SqlClient, projectId: string | null, entityId: string): Promise<ExplorerRelation[]> {
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(entityId);
  const rows = await db.select<unknown[]>(`SELECT r.* FROM relations r WHERE r.project_id IS $1 AND r.deleted_at IS NULL
      AND (r.source_entity_id=$2 OR r.target_entity_id=$2) AND r.user_confirmation IN ('confirmed','edited') ORDER BY r.id LIMIT 500`, [project, id]);
  return projectRelationRows(db, rows.map(value => relationRow.parse(value)));
}

export async function getRelation(db: SqlClient, projectId: string | null, relationId: string): Promise<ExplorerRelation> {
  const rows = await db.select<unknown[]>('SELECT * FROM relations WHERE project_id IS $1 AND id=$2 AND deleted_at IS NULL', [projectSchema.parse(projectId), idSchema.parse(relationId)]);
  if (!rows[0]) throw new AppError('not_found', '关系不存在或不属于当前项目。');
  const row = relationRow.parse(rows[0]);
  const evidence = await listRelationEvidence(db, projectId, row.id);
  return mapRelation(rows[0], evidence.map(item => item.id));
}

export async function listEvidenceForSource(db: SqlClient, projectId: string | null, sourceType: 'note' | 'asset', sourceId: string): Promise<ExplorerEvidence[]> {
  const rows = await db.select<unknown[]>(`SELECT * FROM evidence WHERE project_id IS $1 AND deleted_at IS NULL AND
      ((source_type=$2 AND source_id=$3) OR ($2='asset' AND source_asset_id=$3)) ORDER BY created_at,id LIMIT 500`, [projectSchema.parse(projectId), sourceType, z.string().min(1).max(200).parse(sourceId)]);
  return rows.map(mapEvidence);
}

export async function listKnowledgeForSource(db: SqlClient, projectId: string | null, sourceType: 'note' | 'asset', sourceId: string): Promise<{ entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] }> {
  const project = projectSchema.parse(projectId);
  const source = z.string().min(1).max(200).parse(sourceId);
  const evidence = await listEvidenceForSource(db, project, sourceType, source);
  if (!evidence.length) return { entities: [], relations: [], evidence };
  const evidenceJson = JSON.stringify(evidence.map(item => item.id));
  const entityRows = await db.select<unknown[]>(`SELECT DISTINCT e.* FROM entities e JOIN entity_evidence_links l ON l.entity_id=e.id
      WHERE e.project_id IS $1 AND e.deleted_at IS NULL AND l.deleted_at IS NULL AND l.evidence_id IN (SELECT value FROM json_each($2)) ORDER BY e.name,e.id`, [project, evidenceJson]);
  const relationRows = await db.select<unknown[]>(`SELECT DISTINCT r.* FROM relations r JOIN relation_evidence_links l ON l.relation_id=r.id
      WHERE r.project_id IS $1 AND r.deleted_at IS NULL AND r.user_confirmation IN ('confirmed','edited') AND l.deleted_at IS NULL AND l.evidence_id IN (SELECT value FROM json_each($2)) ORDER BY r.id`, [project, evidenceJson]);
  const relations = await projectRelationRows(db, relationRows.map(value => relationRow.parse(value)));
  return { entities: entityRows.map(mapEntity), relations, evidence };
}

const relationEvidenceLinkRow = z.object({ relation_id: idSchema, evidence_id: z.string().min(1).max(200) });

// Project active link IDs; full evidence reads apply their own record visibility checks.
async function projectRelationRows(db: SqlClient, relations: z.infer<typeof relationRow>[]): Promise<ExplorerRelation[]> {
  if (!relations.length) return [];
  const links = await db.select<unknown[]>('SELECT relation_id,evidence_id FROM relation_evidence_links WHERE deleted_at IS NULL AND relation_id IN (SELECT value FROM json_each($1))', [JSON.stringify(relations.map(row => row.id))]);
  const byRelation = new Map<string, string[]>();
  for (const value of links) {
    const link = relationEvidenceLinkRow.parse(value);
    const ids = byRelation.get(link.relation_id);
    if (ids) ids.push(link.evidence_id);
    else byRelation.set(link.relation_id, [link.evidence_id]);
  }
  return relations.map(row => mapParsedRelation(row, byRelation.get(row.id) ?? []));
}
