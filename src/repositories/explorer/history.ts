import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';
import { explorerHistoryEntrySchema, type ExplorerHistoryEntry } from '../../domain/explorer';
import type { SqlClient } from '../sqliteNoteRepository';
import { idSchema, projectSchema, timestampSchema, operationIdSchema } from './validation';
import { commitExplorerOperation } from './commit';

const historyRow = z.object({ sequence: z.number().int().positive(), operation_id: idSchema, project_id: projectSchema, scope_type: z.enum(['project', 'canvas', 'mindmap', 'timeline']), scope_id: z.string().nullable(), operation_type: z.string(), before_json: z.string(), after_json: z.string(), undone: z.union([z.number(), z.boolean()]), created_at: timestampSchema });

export async function listHistory(db: SqlClient, projectId: string | null, scopeType: 'project' | 'canvas' | 'mindmap' | 'timeline', scopeId: string | null, direction?: 'undo' | 'redo'): Promise<ExplorerHistoryEntry[]> {
  const project = projectSchema.parse(projectId);
  const type = z.enum(['project', 'canvas', 'mindmap', 'timeline']).parse(scopeType);
  const scope = scopeId === null ? null : z.string().min(1).max(200).parse(scopeId);
  const rows = await db.select<unknown[]>(`SELECT sequence,operation_id,project_id,scope_type,scope_id,operation_type,before_json,after_json,undone,created_at
      FROM explorer_history WHERE project_id IS $1 AND scope_type=$2 AND scope_id IS $3
      AND ($4 IS NULL OR undone=CASE $4 WHEN 'redo' THEN 1 ELSE 0 END)
      ORDER BY sequence ${direction === 'redo' ? 'ASC' : 'DESC'} LIMIT 100`, [project, type, scope, direction ?? null]);
  return rows.map(value => {
    const row = historyRow.parse(value);
    const object = z.record(z.string(), z.unknown());
    return explorerHistoryEntrySchema.parse({ sequence: row.sequence, operationId: row.operation_id, projectId: row.project_id, scopeType: row.scope_type, scopeId: row.scope_id, operationType: row.operation_type, before: object.parse(JSON.parse(row.before_json) as unknown), after: object.parse(JSON.parse(row.after_json) as unknown), undone: !!row.undone, createdAt: row.created_at });
  });
}

export async function applyHistory(db: SqlClient, projectId: string | null, scopeType: 'project' | 'canvas' | 'mindmap' | 'timeline', scopeId: string | null, direction: 'undo' | 'redo', operationId = crypto.randomUUID()): Promise<ExplorerHistoryEntry> {
  const entry = (await listHistory(db, projectId, scopeType, scopeId, direction))[0];
  if (!entry) throw new AppError('not_found', direction === 'undo' ? '没有可撤销的已提交操作。' : '没有可重做的操作。');
  await commitExplorerOperation(db, 'apply_history', projectId, { commandId: entry.operationId, scopeType, scopeId, direction }, operationIdSchema.parse(operationId));
  return entry;
}
