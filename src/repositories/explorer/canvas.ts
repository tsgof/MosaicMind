import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';
import { canvasEdgeInputSchema, canvasInputSchema, canvasNodeInputSchema, canvasViewportSchema, nodeLayoutSchema, type CanvasEdgeInput, type CanvasInput, type CanvasNodeInput, type CanvasViewport, type ExplorerCanvas, type ExplorerCanvasEdge, type ExplorerCanvasNode, type ExplorerSource, type NodeLayoutInput } from '../../domain/explorer';
import type { SqlClient } from '../sqliteNoteRepository';
import { idSchema, projectSchema, timestampSchema, operationIdSchema } from './validation';
import { commitExplorerOperation } from './commit';

const canvasRow = z.object({ id: idSchema, project_id: projectSchema, name: z.string(), viewport_json: z.string(), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const nodeRow = z.object({ id: idSchema, canvas_id: idSchema, node_type: z.string(), source_type: z.enum(['entity', 'relation', 'note', 'asset', 'event']).nullable(), source_id: idSchema.nullable(), data_json: z.string(), x: z.number(), y: z.number(), width: z.number(), height: z.number(), collapsed: z.union([z.number(), z.boolean()]), color: z.string().nullable(), group_id: idSchema.nullable(), z_index: z.number().int(), layout_state: z.enum(['auto', 'manual', 'locked']), revision: z.number().int().positive(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });
const edgeRow = z.object({ id: idSchema, canvas_id: idSchema, source_node_id: idSchema, target_node_id: idSchema, relation_id: idSchema.nullable(), edge_kind: z.enum(['relation', 'freeform']), label: z.string().nullable(), created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable() });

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

export async function listCanvasSources(db: SqlClient, projectId: string | null, limit = 500): Promise<ExplorerSource[]> {
  const project = projectSchema.parse(projectId);
  const page = z.number().int().min(1).max(2000).parse(limit);
  const rows = await db.select<unknown[]>(`SELECT source_type,source_id,title,subtitle FROM (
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

export async function createCanvas(db: SqlClient, input: CanvasInput, operationId = crypto.randomUUID()): Promise<ExplorerCanvas> {
  const parsed = canvasInputSchema.parse(input);
  const id = operationIdSchema.parse(operationId);
  const after = { id, name: parsed.name, viewport: parsed.viewport ?? { x: 0, y: 0, zoom: 1 } };
  await commitExplorerOperation(db, 'create_canvas', parsed.projectId, after, id, {}, 'canvas', id);
  const rows = await db.select<unknown[]>('SELECT * FROM canvases WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [id, parsed.projectId]);
  if (!rows[0]) throw new AppError('storage', '画布创建后无法读取。');
  return mapCanvas(rows[0]);
}

export async function listCanvases(db: SqlClient, projectId: string | null): Promise<ExplorerCanvas[]> {
  const rows = await db.select<unknown[]>('SELECT * FROM canvases WHERE project_id IS $1 AND deleted_at IS NULL ORDER BY updated_at DESC,id', [projectSchema.parse(projectId)]);
  return rows.map(mapCanvas);
}

export async function createCanvasNode(db: SqlClient, input: CanvasNodeInput, projectId: string | null, operationId = crypto.randomUUID()): Promise<ExplorerCanvasNode> {
  const parsed = canvasNodeInputSchema.parse(input);
  const project = projectSchema.parse(projectId);
  const id = operationIdSchema.parse(operationId);
  const after = { id, canvasId: parsed.canvasId, nodeType: parsed.nodeType, sourceType: parsed.source.sourceType, sourceId: parsed.source.sourceId, dataJson: parsed.dataJson, x: parsed.x, y: parsed.y, width: parsed.width ?? 220, height: parsed.height ?? 96, collapsed: parsed.collapsed ?? false, color: parsed.color ?? null, groupId: parsed.groupId ?? null, zIndex: parsed.zIndex ?? 0, layoutState: parsed.layoutState ?? 'auto' };
  await commitExplorerOperation(db, 'create_canvas_node', project, after, id, {}, 'canvas', parsed.canvasId);
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_nodes WHERE id=$1 AND deleted_at IS NULL', [id]);
  const node = rows[0] ? mapNode(rows[0]) : null;
  if (!node) throw new AppError('storage', '画布节点写入后无法读取其来源。');
  return node;
}

export async function listCanvasNodes(db: SqlClient, canvasId: string): Promise<ExplorerCanvasNode[]> {
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_nodes WHERE canvas_id=$1 AND deleted_at IS NULL AND source_type IS NOT NULL AND source_id IS NOT NULL ORDER BY z_index,id', [idSchema.parse(canvasId)]);
  return rows.map(mapNode).filter((node): node is ExplorerCanvasNode => node !== null);
}

export async function createCanvasEdge(db: SqlClient, input: CanvasEdgeInput, projectId: string | null, operationId = crypto.randomUUID()): Promise<ExplorerCanvasEdge> {
  const parsed = canvasEdgeInputSchema.parse(input);
  const project = projectSchema.parse(projectId);
  const id = operationIdSchema.parse(operationId);
  const after = { id, canvasId: parsed.canvasId, sourceNodeId: parsed.sourceNodeId, targetNodeId: parsed.targetNodeId, relationId: parsed.relationId ?? null, label: parsed.label ?? null };
  await commitExplorerOperation(db, 'create_canvas_edge', project, after, id, {}, 'canvas', parsed.canvasId);
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_edges WHERE id=$1 AND deleted_at IS NULL', [id]);
  if (!rows[0]) throw new AppError('storage', '画布连接写入后无法读取。');
  return mapEdge(rows[0]);
}

export async function listCanvasEdges(db: SqlClient, canvasId: string): Promise<ExplorerCanvasEdge[]> {
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_edges WHERE canvas_id=$1 AND deleted_at IS NULL ORDER BY id', [idSchema.parse(canvasId)]);
  return rows.map(mapEdge);
}

export async function deleteCanvasNode(db: SqlClient, canvasId: string, projectId: string | null, nodeId: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<void> {
  const canvas = idSchema.parse(canvasId);
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(nodeId);
  const revision = z.number().int().positive().parse(expectedRevision);
  const node = (await listCanvasNodes(db, canvas)).find(item => item.id === id);
  if (!node || node.revision !== revision) throw new AppError('conflict', '画布节点已发生变化，请刷新后重试。');
  const edges = (await listCanvasEdges(db, canvas)).filter(edge => edge.sourceNodeId === id || edge.targetNodeId === id);
  await commitExplorerOperation(db, 'delete_canvas_node', project, { id, canvasId: canvas, expectedRevision: revision }, operationIdSchema.parse(operationId), { node, edges }, 'canvas', canvas);
}

export async function deleteCanvasEdge(db: SqlClient, canvasId: string, projectId: string | null, edgeId: string, operationId = crypto.randomUUID()): Promise<void> {
  const canvas = idSchema.parse(canvasId);
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(edgeId);
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_edges WHERE id=$1 AND canvas_id=$2', [id, canvas]);
  if (!rows[0]) throw new AppError('not_found', '画布连接不存在。');
  const edge = mapEdge(rows[0]);
  await commitExplorerOperation(db, 'delete_canvas_edge', project, { id, canvasId: canvas }, operationIdSchema.parse(operationId), edge, 'canvas', canvas);
}

export async function restoreCanvasNode(db: SqlClient, canvasId: string, projectId: string | null, nodeId: string, expectedRevision: number, operationId = crypto.randomUUID()): Promise<ExplorerCanvasNode> {
  const canvas = idSchema.parse(canvasId);
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(nodeId);
  const revision = z.number().int().positive().parse(expectedRevision);
  await commitExplorerOperation(db, 'restore_canvas_node', project, { id, canvasId: canvas, expectedRevision: revision }, operationIdSchema.parse(operationId));
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_nodes WHERE id=$1 AND deleted_at IS NULL', [id]);
  const restored = rows[0] ? mapNode(rows[0]) : null;
  if (!restored) throw new AppError('storage', '画布节点恢复后无法读取。');
  return restored;
}

export async function restoreCanvasEdge(db: SqlClient, canvasId: string, projectId: string | null, edgeId: string, operationId = crypto.randomUUID()): Promise<ExplorerCanvasEdge> {
  const canvas = idSchema.parse(canvasId);
  const project = projectSchema.parse(projectId);
  const id = idSchema.parse(edgeId);
  await commitExplorerOperation(db, 'restore_canvas_edge', project, { id, canvasId: canvas }, operationIdSchema.parse(operationId));
  const rows = await db.select<unknown[]>('SELECT * FROM canvas_edges WHERE id=$1 AND deleted_at IS NULL', [id]);
  if (!rows[0]) throw new AppError('storage', '画布连接恢复后无法读取。');
  return mapEdge(rows[0]);
}

export async function saveCanvasLayout(db: SqlClient, canvasId: string, projectId: string | null, expectedRevision: number, viewport: CanvasViewport, layouts: NodeLayoutInput[], mode: 'manual' | 'auto', operationId = crypto.randomUUID()): Promise<ExplorerCanvas> {
  const canvas = idSchema.parse(canvasId);
  const project = projectSchema.parse(projectId);
  const expected = z.number().int().positive().parse(expectedRevision);
  const parsedViewport = canvasViewportSchema.parse(viewport);
  const parsedLayouts = z.array(nodeLayoutSchema).max(5000).parse(layouts);
  const after = { canvasId: canvas, expectedRevision: expected, viewport: parsedViewport, layouts: parsedLayouts, mode };
  const canvasRows = await db.select<unknown[]>('SELECT viewport_json FROM canvases WHERE id=$1 AND project_id IS $2 AND revision=$3 AND deleted_at IS NULL', [canvas, project, expected]);
  if (!canvasRows[0]) throw new AppError('conflict', '画布已发生变化，请刷新后重试。');
  const priorViewport = canvasViewportSchema.parse(JSON.parse(z.object({ viewport_json: z.string() }).parse(canvasRows[0]).viewport_json) as unknown);
  const currentNodes = new Map((await listCanvasNodes(db, canvas)).map(node => [node.id, node]));
  const beforeLayouts = parsedLayouts.map(layout => {
    const node = currentNodes.get(layout.id);
    if (!node || node.revision !== layout.revision) throw new AppError('conflict', '画布节点已发生变化，请刷新后重试。');
    return { ...layout, x: node.x, y: node.y, width: node.width, height: node.height, collapsed: node.collapsed, color: node.color, groupId: node.groupId, zIndex: node.zIndex, layoutState: node.layoutState, revision: node.revision };
  });
  await commitExplorerOperation(db, 'save_canvas_layout', project, after, operationIdSchema.parse(operationId), { ...after, viewport: priorViewport, layouts: beforeLayouts }, 'canvas', canvas);
  const rows = await db.select<unknown[]>('SELECT * FROM canvases WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [canvas, project]);
  if (!rows[0]) throw new AppError('not_found', '画布不存在或不属于当前项目。');
  return mapCanvas(rows[0]);
}
