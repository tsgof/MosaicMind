import { z } from 'zod';
import { patchSchema } from './markdownPatch';

export const id = z.uuid();
export const project = id.nullable();
const version = z.number().int().nonnegative();
const scope = { projectId: project, noteId: id };
const session = { ...scope, sessionId: id, localVersion: version, expectedRevision: version };
const operation = { operationId: id };
export const requests = {
  notes_list: z.strictObject({ projectId: project, query: z.string().max(1024).default(''),
    cursor: z.strictObject({ updatedAt: z.string().max(100), id }).nullable().default(null) }),
  notes_read: z.strictObject({ ...scope, source: z.enum(['saved', 'draft']), offset: version.default(0), limit: z.number().int().min(1).max(16384).default(4096) }),
  notes_open: z.strictObject(scope),
  notes_create: z.strictObject({ projectId: project, ...operation, title: z.string().max(200), source: z.string().max(65536) }),
  notes_patch: z.strictObject({ ...session, ...operation, patches: z.array(patchSchema).min(1).max(64) }),
  notes_save: z.strictObject({ ...session, ...operation }),
  notes_markdown_copy: z.strictObject({ ...session, ...operation }),
  operations_get: z.strictObject({ projectId: project, ...operation }),
} as const;
export type CommandName = keyof typeof requests;
export const errorSchema = z.strictObject({
  code: z.enum(['invalid_arguments', 'permission_denied', 'not_visible', 'session_expired', 'version_conflict',
    'ime_busy', 'app_unavailable', 'budget_exceeded', 'operation_mismatch', 'unknown', 'confirmation_required', 'failed']),
  message: z.string().max(1024), retryable: z.boolean(), next: z.enum(['correct_arguments', 'authorize', 'query_operation', 'read_state', 'open_document', 'finish_composition', 'retry', 'none']),
});
export const resultSchema = z.strictObject({
  version: z.literal(1), correlationId: id, operationId: id.nullable(),
  state: z.enum(['queried', 'draft_applied', 'committed', 'awaiting_user', 'conflict', 'unknown', 'failed', 'cancelled']),
  noteId: id.nullable(), sessionId: id.nullable(), localVersion: version.nullable(), revision: version.nullable(),
  data: z.strictObject({
    title: z.string().optional(), format: z.enum(['markdown', 'tiptap']).optional(),
    source: z.string().optional(), total: version.optional(), offset: version.optional(), nextOffset: version.nullable().optional(),
    items: z.array(z.strictObject({ id, title: z.string(), revision: version })).max(50).optional(),
    nextCursor: z.strictObject({ updatedAt: z.string(), id }).nullable().optional(),
    saveStatus: z.enum(['saved', 'dirty', 'saving', 'error']).optional(),
    receipt: z.strictObject({ operationId: id, noteId: id, revision: version }).optional(),
  }), error: errorSchema.nullable(),
});
export type ApplicationResult = z.infer<typeof resultSchema>;
export type Action = 'read' | 'draft_read' | 'navigate' | 'create' | 'edit' | 'save';
export const actions: Record<CommandName, Action> = {
  notes_list: 'read', notes_read: 'read', notes_open: 'navigate', notes_create: 'create', notes_patch: 'edit', notes_save: 'save', operations_get: 'read',
  notes_markdown_copy: 'create',
};
export const descriptions: Record<CommandName, string> = {
  notes_list: 'v1 项目内已保存笔记列表，50 项游标分页。',
  notes_read: 'v1 读取已保存或独立授权的当前草稿；UTF-16 范围分页。旧 TipTap 暂不输出正文。',
  notes_open: 'v1 打开授权笔记；已有未保存输入时拒绝导航。',
  notes_create: 'v1 幂等创建 Markdown 笔记；返回原事务回执，不自动切换活动文档。',
  notes_patch: 'v1 对当前 Markdown 编辑器应用有原文前置条件的 UTF-16 局部补丁，单次撤销；不是持久保存。插入换行须与文档 EOL 相同。',
  notes_save: 'v1 固定会话快照经现有保存协调器持久提交，返回原操作回执；冲突不重新基线。',
  notes_markdown_copy: 'v1 请求将当前旧 TipTap 的固定草稿有损转换为新的 Markdown 副本；只在应用可信窗口确认后继续原操作，不修改原记录或编辑器。operations_get 查询原结果。',
  operations_get: 'v1 查询本连接原操作；内存记录限当前连接和进程，不表示持久任务总表。',
};
