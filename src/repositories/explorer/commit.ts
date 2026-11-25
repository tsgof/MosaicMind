import { z } from 'zod';
import { AppError } from '../../infrastructure/errors';
import type { SqlClient } from '../sqliteNoteRepository';
import { projectSchema } from './validation';

const receiptRow = z.object({ operation_type: z.string(), project_id: projectSchema, before_json: z.string(), after_json: z.string(), history_scope_type: z.enum(['project', 'canvas', 'mindmap', 'timeline']).nullable(), history_scope_id: z.string().nullable() });

export async function commitExplorerOperation(db: SqlClient, operationType: string, projectId: string | null, after: unknown, operationId: string, before: unknown = {}, scopeType?: 'project' | 'canvas' | 'mindmap' | 'timeline', scopeId?: string | null): Promise<void> {
  const project = projectSchema.parse(projectId);
  const beforeJson = JSON.stringify(before);
  const afterJson = JSON.stringify(after);
  try {
    await db.execute('INSERT INTO explorer_operations(operation_id,project_id,operation_type,before_json,after_json,history_scope_type,history_scope_id) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(operation_id) DO NOTHING', [operationId, project, operationType, beforeJson, afterJson, scopeType ?? null, scopeId ?? null]);
  } catch (error) {
    const message = String(error);
    if (message.includes('explorer_canvas_conflict') || message.includes('explorer_layout_conflict') || message.includes('explorer_mindmap_layout_conflict') || message.includes('explorer_revision_conflict') || message.includes('explorer_history_conflict')) throw new AppError('conflict', '知识数据已在其他位置发生变化，请刷新后重试。', error);
    if (message.includes('explorer_endpoint_missing') || message.includes('explorer_source_missing') || message.includes('explorer_canvas_endpoint_missing') || message.includes('explorer_relation_mismatch') || message.includes('explorer_evidence_missing') || message.includes('explorer_canvas_missing')) throw new AppError('invalid_input', '知识对象、来源或画布关联无效；未写入变更。', error);
    if (message.includes('explorer_id_exists')) throw new AppError('conflict', '对象 ID 已存在，请刷新后重试。', error);
    throw new AppError('storage', '知识探索数据写入失败；已有笔记和素材未受影响。', error);
  }
  const rows = await db.select<unknown[]>('SELECT operation_type,project_id,before_json,after_json,history_scope_type,history_scope_id FROM explorer_operations WHERE operation_id=$1', [operationId]);
  const receipt = receiptRow.parse(rows[0]);
  if (receipt.operation_type !== operationType || receipt.project_id !== project || receipt.before_json !== beforeJson || receipt.after_json !== afterJson || receipt.history_scope_type !== (scopeType ?? null) || receipt.history_scope_id !== (scopeId ?? null)) throw new AppError('invalid_input', '操作 ID 已用于不同内容，未重复应用。');
}
