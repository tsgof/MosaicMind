import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';
import { entityInputSchema, relationInputSchema, type EntityInput, type ExplorerEntity, type ExplorerRelation, type MindmapNodeLayout, type MindmapNodeLayoutInput, type RelationInput } from '../../domain/explorer';
import type { SqlClient } from '../sqliteNoteRepository';
import { idSchema, projectSchema, operationIdSchema } from './validation';
import { getEntity, getRelation, listEntityRelations, listRelationEvidence, mapRelation } from './graphQueries';
import { commitExplorerOperation } from './commit';

export async function createEntity(db: SqlClient, input: EntityInput, operationId = crypto.randomUUID(), historyScope: 'project' | 'mindmap' = 'project'): Promise<ExplorerEntity> {
  const parsed = entityInputSchema.parse(input);
  const id = operationIdSchema.parse(operationId);
  const after = { id, name: parsed.name, kind: parsed.kind, description: parsed.description ?? null, aliases: parsed.aliases ?? [], evidenceIds: parsed.evidenceIds ?? [] };
  await commitExplorerOperation(db, 'create_entity', parsed.projectId, after, id, {}, historyScope, parsed.projectId);
  return getEntity(db, parsed.projectId, id);
}

export async function createMindmapNode(db: SqlClient, projectId: string | null, parentEntityId: string, name: string, operationId = crypto.randomUUID(), historyScope: 'mindmap' = 'mindmap'): Promise<{ entity: ExplorerEntity; relation: ExplorerRelation }> {
  const project = projectSchema.parse(projectId);
  const parent = idSchema.parse(parentEntityId);
  const label = z.string().trim().min(1).max(200).parse(name);
  const id = operationIdSchema.parse(operationId);
  const relationId = crypto.randomUUID();
  const after = { id, name: label, kind: '概念', description: null, aliases: [], evidenceIds: [], parentEntityId: parent, relationId, relationKind: '层级', hierarchy: true };
  await commitExplorerOperation(db, 'create_mindmap_node', project, after, id, {}, historyScope, project);
  const entity = await getEntity(db, project, id);
  const relations = await listEntityRelations(db, project, id);
  const relation = relations.find(item => item.id === relationId);
  if (!relation) throw new AppError('storage', '层级关系写入后无法读取。');
  return { entity, relation };
}

export async function createMindmapSibling(db: SqlClient, projectId: string | null, siblingEntityId: string, name: string): Promise<{ entity: ExplorerEntity; relation: ExplorerRelation | null }> {
  const project = projectSchema.parse(projectId);
  const sibling = idSchema.parse(siblingEntityId);
  const parentRows = await db.select<unknown[]>(`SELECT r.source_entity_id FROM relations r JOIN entities e ON e.id=r.target_entity_id
      WHERE r.project_id IS $1 AND r.target_entity_id=$2 AND r.hierarchy=1 AND r.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY r.created_at LIMIT 1`, [project, sibling]);
  const parent = parentRows[0] ? z.object({ source_entity_id: idSchema }).parse(parentRows[0]).source_entity_id : null;
  if (!parent) return { entity: await createEntity(db, { projectId: project, name, kind: '概念' }), relation: null };
  const result = await createMindmapNode(db, project, parent, name);
  return result;
}

export async function listMindmapLayouts(db: SqlClient, projectId: string | null, entityIds: string[]): Promise<MindmapNodeLayout[]> {
  const project = projectSchema.parse(projectId);
  const ids = z.array(idSchema).max(5000).parse(entityIds);
  if (!ids.length) return [];
  const rows = await db.select<unknown[]>(`SELECT l.entity_id,l.x,l.y,l.layout_state,l.revision FROM mindmap_node_layouts l
      JOIN entities e ON e.id=l.entity_id WHERE e.project_id IS $1 AND e.deleted_at IS NULL AND l.entity_id IN (${ids.map((_, index) => `$${index + 2}`).join(',')})`, [project, ...ids]);
  return rows.map(value => {
    const row = z.object({ entity_id: idSchema, x: z.number(), y: z.number(), layout_state: z.enum(['auto', 'manual', 'locked']), revision: z.number().int().positive() }).parse(value);
    return { entityId: row.entity_id, x: row.x, y: row.y, layoutState: row.layout_state, revision: row.revision };
  });
}

export async function saveMindmapLayouts(db: SqlClient, projectId: string | null, layouts: MindmapNodeLayoutInput[], mode: 'manual' | 'auto', operationId = crypto.randomUUID()): Promise<MindmapNodeLayout[]> {
  const project = projectSchema.parse(projectId);
  const parsed = z.array(z.object({ entityId: idSchema, x: z.number().finite(), y: z.number().finite(), layoutState: z.enum(['auto', 'manual', 'locked']), revision: z.number().int().positive() }).strict()).max(5000).parse(layouts);
  if (!parsed.length) return [];
  const id = operationIdSchema.parse(operationId);
  const before = await listMindmapLayouts(db, project, parsed.map(layout => layout.entityId));
  await commitExplorerOperation(db, 'save_mindmap_layout', project, { layouts: parsed, mode }, id, { layouts: before }, 'mindmap', project);
  return listMindmapLayouts(db, project, parsed.map(layout => layout.entityId));
}

export async function renameEntity(db: SqlClient, projectId: string | null, entityId: string, name: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<ExplorerEntity> {
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(entityId);
  const parsedName = z.string().trim().min(1).max(200).parse(name);
  const expected = z.number().int().positive().parse(expectedRevision);
  const current = await getEntity(db, project, id);
  if (current.revision !== expected) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
  await commitExplorerOperation(db, 'rename_entity', project, { id, name: parsedName, expectedRevision: expected }, operationIdSchema.parse(operationId), { id, name: current.name, revision: current.revision }, 'mindmap', project);
  return getEntity(db, project, id);
}

export async function deleteEntity(db: SqlClient, projectId: string | null, entityId: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<void> {
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(entityId);
  const expected = z.number().int().positive().parse(expectedRevision);
  const current = await getEntity(db, project, id);
  if (current.revision !== expected) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
  const relationRows = await db.select<unknown[]>(`SELECT r.* FROM relations r WHERE r.project_id IS $1 AND r.deleted_at IS NULL
      AND (r.source_entity_id=$2 OR r.target_entity_id=$2) ORDER BY r.id LIMIT 5001`, [project, id]);
  if (relationRows.length > 5000) throw new AppError('invalid_input', '该实体关联的关系超过历史快照上限，未执行删除。');
  const relations = relationRows.map(value => mapRelation(value, []));
  await commitExplorerOperation(db, 'delete_entity', project, { id, expectedRevision: expected }, operationIdSchema.parse(operationId), { entity: current, relations }, 'mindmap', project);
}

export async function createRelation(db: SqlClient, input: RelationInput, operationId = crypto.randomUUID(), historyScope: 'project' | 'mindmap' = 'project'): Promise<ExplorerRelation> {
  const parsed = relationInputSchema.parse(input);
  const id = operationIdSchema.parse(operationId);
  const after = { id, sourceEntityId: parsed.sourceEntityId, targetEntityId: parsed.targetEntityId, kind: parsed.kind, confidence: parsed.confidence ?? null, aiInferred: parsed.aiInferred ?? false, confirmation: parsed.confirmation ?? 'confirmed', hierarchy: parsed.hierarchy ?? false, evidenceIds: parsed.evidenceIds ?? [] };
  await commitExplorerOperation(db, 'create_relation', parsed.projectId, after, id, {}, historyScope, parsed.projectId);
  const rows = await db.select<unknown[]>('SELECT * FROM relations WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [id, parsed.projectId]);
  if (!rows[0]) throw new AppError('storage', '关系写入后无法读取。');
  const evidence = await listRelationEvidence(db, parsed.projectId, id);
  return mapRelation(rows[0], evidence.map(item => item.id));
}

export async function deleteRelation(db: SqlClient, projectId: string | null, relationId: string, expectedRevision: number, operationId = crypto.randomUUID(), historyScope: 'project' | 'mindmap' = 'project'): Promise<void> {
  const project = projectSchema.parse(projectId);
  const relation = await getRelation(db, project, idSchema.parse(relationId));
  const revision = z.number().int().positive().parse(expectedRevision);
  if (relation.revision !== revision) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。');
  await commitExplorerOperation(db, 'delete_relation', project, { id: relation.id, expectedRevision: revision }, operationIdSchema.parse(operationId), relation, historyScope, project);
}
