import { z } from 'zod';
import { backupSummarySchema } from '../domain/documentBackup';
import type { DocumentBackupStore } from './documentBackup';

// Host authorization is supplied out of band, never taken from tool arguments.
export interface BackupAuthorization {
  scopes: readonly ('backup:read' | 'backup:create' | 'backup:restore')[];
  confirmedRestoreIds: readonly string[];
}
const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status') }).strict(),
  z.object({ action: z.literal('inspect') }).strict(),
  z.object({ action: z.literal('start'), mode: z.enum(['create', 'restore']) }).strict(),
  ...(['confirm', 'retry', 'cancel', 'resume', 'release'] as const).map(action => z.object({ action: z.literal(action), operationId: z.uuid() }).strict()),
]);
const receipt = z.object({ id: z.uuid(), phase: z.enum(['restored', 'uncommitted', 'unknown']), result: z.unknown().optional(), error: z.string().optional() }).strict();
const output = z.object({
  version: z.literal(1), operationId: z.uuid().nullable(), phase: z.string(), busy: z.boolean(), completed: z.number().int().nonnegative(),
  pendingConfirmation: z.boolean(), summary: backupSummarySchema.omit({ whiteboards: true, whiteboardHistory: true, bookmarks: true }).nullable(), restores: z.array(receipt),
  error: z.object({ code: z.enum(['permission_denied', 'invalid_arguments', 'operation_mismatch', 'confirmation_required', 'unresolved', 'failed']), message: z.string() }).strict().nullable(),
}).strict();

/** MCP tools/list + tools/call adapter over the SAME UI task store. Transport owns authentication. */
export function createDocumentBackupTools(store: DocumentBackupStore, authorize: () => BackupAuthorization) {
  return backupTools(store, authorize, 1);
}
export function createDocumentBackupToolsV2(store: DocumentBackupStore, authorize: () => BackupAuthorization) {
  return backupTools(store, authorize, 2);
}
function backupTools(store: DocumentBackupStore, authorize: () => BackupAuthorization, version: 1 | 2) {
  const schema = version === 1 ? output : output.extend({ version: z.literal(2), summary: backupSummarySchema.nullable() });
  const name = version === 1 ? 'workspace_backup' : 'workspace_backup_v2';
  const status = (error: z.infer<typeof output>['error'] = null) => {
    const s = store.getState();
    if (version === 1 && s.formatVersion > 3) return schema.parse({ version, operationId: null, phase: 'failed', busy: false, completed: 0, pendingConfirmation: false, summary: null, restores: [], error: error ?? { code: 'failed', message: 'v4 备份须使用独立 workspace_backup_v2 适配器或可信备份界面；旧 v1 不返回白板数据。' } });
    return schema.parse({ version, operationId: s.id, phase: s.phase, busy: s.busy, completed: s.completed,
      pendingConfirmation: s.pendingConfirmation, summary: s.summary, restores: s.restores,
      error: error ?? (s.error ? { code: s.phase === 'unknown' ? 'unresolved' : 'failed', message: s.error } : null) });
  };
  const run = async (raw: unknown) => {
    const parsed = input.safeParse(raw);
    if (!parsed.success && !authorize().scopes.includes('backup:read')) return schema.parse({ version, operationId: null, phase: 'denied', busy: false, completed: 0, pendingConfirmation: false, summary: null, restores: [], error: { code: 'permission_denied', message: '需要用户授权 backup:read' } });
    if (!parsed.success) return status({ code: 'invalid_arguments', message: parsed.error.message });
    const args = parsed.data, auth = authorize();
    const scope = args.action === 'start' ? args.mode === 'create' ? 'backup:create' : 'backup:restore'
      : ['status', 'inspect'].includes(args.action) ? 'backup:read' : ['resume', 'confirm'].includes(args.action) ? 'backup:restore' : store.getState().mode === 'create' ? 'backup:create' : 'backup:restore';
    if (!auth.scopes.includes(scope)) {
      // Denial must not disclose workspace names, hashes or durable tasks.
      return schema.parse({ version, operationId: null, phase: 'denied', busy: false, completed: 0, pendingConfirmation: false, summary: null, restores: [], error: { code: 'permission_denied', message: `需要用户授权 ${scope}` } });
    }
    if (version === 1 && store.getState().formatVersion > 3) return status();
    const s = store.getState();
    if ('operationId' in args && args.action !== 'resume' && args.operationId !== s.id) return status({ code: 'operation_mismatch', message: '操作 ID 与当前固定任务不符' });
    if (args.action === 'confirm' && !auth.confirmedRestoreIds.includes(args.operationId)) return status({ code: 'confirmation_required', message: '需要用户确认此原操作的预检范围、预算和遗漏' });
    if (args.action === 'release' && (s.busy || s.phase === 'unknown' || (s.confirmed && s.phase !== 'restored'))) return status({ code: 'unresolved', message: '原恢复尚未确认完成，不能释放或另开操作' });
    if (args.action === 'start' && (s.id || s.busy || s.phase === 'unknown' || s.restores.some(r => r.phase !== 'restored'))) return status({ code: 'unresolved', message: '已有任务；查询或重试原操作' });
    try {
      if (args.action === 'inspect') await s.inspect();
      else if (args.action === 'resume') {
        if (s.id || s.busy) return status({ code: 'unresolved', message: '请先处理当前原任务' });
        if (!s.restores.some(r => r.id === args.operationId)) return status({ code: 'operation_mismatch', message: '请先发现原持久任务' });
        // Resuming can commit an already-confirmed durable intent, never a new restore.
        void s.resume(args.operationId);
      } else if (args.action === 'start') void s.start(args.mode);
      else if (args.action === 'confirm') void s.confirm();
      else if (args.action === 'retry') void s.retry();
      else if (args.action === 'cancel') await s.cancel();
      else if (args.action === 'release') await s.dismiss();
      return status();
    } catch (error) { return status({ code: 'failed', message: String(error) }); }
  };
  const tool = { name, description: version === 1 ? 'v1: 查询/创建 v3 已提交笔记与导图备份、预检并确认恢复独立副本；查询真实进度、取消、重试或继续原持久任务。排除未提交草稿。start 的系统文件选择仍需用户完成；confirm 需要宿主对原 operationId 的明确用户授权。' : 'v2: v5 已提交笔记、导图、白板、文档书签及保留历史和受管资源备份；共用宿主备份任务、范围确认、真实状态、取消和原任务重试。书签可含草稿定位片段，不备份完整未提交草稿会话；系统选文件和恢复须可信用户确认。', inputSchema: version === 1 ? z.toJSONSchema(input) : { ...z.toJSONSchema(input), type: 'object' }, outputSchema: z.toJSONSchema(schema) };
  return {
    run,
    async handle(method: string, params?: unknown) {
      if (method === 'tools/list') return { tools: [tool] };
      if (method !== 'tools/call') throw new Error('Method not found');
      const call = z.object({ name: z.literal(name), arguments: z.unknown() }).strict().parse(params);
      const result = await run(call.arguments);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null };
    },
  };
}
