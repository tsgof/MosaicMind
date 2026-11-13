import { z } from 'zod';
import { boardId } from './domain';
import { boardCommandSchema, WhiteboardHandlers } from './handlers';
import type { WhiteboardWorkspace } from './workspace';
import { boardIntent, type BoardTask } from './repository';
import { boardResultData } from './toolResults';

const binding = { documentId: boardId, sessionId: boardId, localVersion: z.number().int().nonnegative(), expectedRevision: z.number().int().nonnegative() };
const base = { version: z.literal(1), projectId: boardId.nullable() };
export const boardToolInput = z.discriminatedUnion('action', [
  z.strictObject({ ...base, action: z.literal('list'), trash: z.boolean().default(false), offset: z.number().int().min(0).max(100000).default(0) }),
  z.strictObject({ ...base, action: z.literal('state'), documentId: boardId }),
  z.strictObject({ ...base, action: z.literal('read'), documentId: boardId, source: z.enum(['saved', 'draft']).default('saved'), offset: z.number().int().min(0).max(5000).default(0), limit: z.number().int().min(1).max(128).default(64), snapshot: z.strictObject(binding).optional() }),
  z.strictObject({ ...base, action: z.literal('create'), operationId: boardId, title: z.string().trim().min(1).max(200) }),
  z.strictObject({ ...base, action: z.literal('open'), operationId: boardId, documentId: boardId }),
  z.strictObject({ ...base, action: z.literal('edit'), operationId: boardId, ...binding, commands: z.array(boardCommandSchema).min(1).max(128) }),
  z.strictObject({ ...base, action: z.enum(['save', 'delete', 'restore', 'undo', 'redo', 'close']), operationId: boardId, ...binding }),
  z.strictObject({ ...base, action: z.enum(['import', 'export']), operationId: boardId, ...binding, format: z.enum(['drawnix', 'png']).default('drawnix') }),
  z.strictObject({ ...base, action: z.enum(['task_get', 'task_cancel', 'task_retry']), operationId: boardId }),
]);
export const boardToolOutput = z.strictObject({ version: z.literal(1), correlationId: boardId, operationId: boardId.nullable(), state: z.enum(['completed', 'applied', 'committed', 'awaiting_user', 'cancelled', 'unknown', 'failed']), data: boardResultData, error: z.strictObject({ code: z.string().max(80), message: z.string().max(2048), retryable: z.boolean() }).nullable() });
export type BoardToolResult = Omit<z.infer<typeof boardToolOutput>, 'data'> & { data: Record<string, unknown> };
export type BoardFileRequest = Extract<z.infer<typeof boardToolInput>, { action: 'import' | 'export' }>;
export type BoardFileHandler = (input: BoardFileRequest, signal: AbortSignal | undefined, authorized: () => boolean) => Promise<BoardToolResult>;
export interface BoardGrant { principalId: string; generation: string; projectId: string | null; objects: 'all' | readonly string[]; actions: readonly ('read' | 'draft_read' | 'create' | 'edit' | 'save' | 'delete' | 'import' | 'export')[] }
export function boardDescriptor() { return { name: 'whiteboards_v1', description: '图示白板独立版本接口。list/state/read 分页查询；先 state 获得活动文档/会话/localVersion/revision，再 edit 批量节点、形状、连线和主题（一次撤销）、save、undo/redo。create 不自动打开；open/close 须可信 UI 确认，不能静默切走草稿；只允许修改当前活动对象。删除及文件导入导出须可信 UI 确认并续办同 operationId；模型不能传路径或自行批准。task_get/cancel/retry 查询/续办原任务。图片只能引用宿主已确认的资源 ID，不读取远程 URL。', inputSchema: { ...z.toJSONSchema(boardToolInput), type: 'object' as const }, outputSchema: z.toJSONSchema(boardToolOutput), annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } }; }
export function createWhiteboardTool(workspace: WhiteboardWorkspace, authorize: () => BoardGrant | null) {
  const handlers = new WhiteboardHandlers(workspace), running = new Set<string>();
  const approvals = new Map<string, { generation: string; input: z.infer<typeof boardToolInput> }>();
  const result = (op: string | null, state: BoardToolResult['state'], data: Record<string, unknown> = {}, error: BoardToolResult['error'] = null): BoardToolResult => boardToolOutput.parse({ version: 1, correlationId: crypto.randomUUID(), operationId: op, state, data, error });
  const allowed = (projectId: string | null, action: BoardGrant['actions'][number], id?: string) => { const g = authorize(); return !!g && g.projectId === projectId && g.actions.includes(action) && (g.objects === 'all' || !id && action === 'read' || !!id && g.objects.includes(id)); };
  async function run(raw: unknown, signal?: AbortSignal, confirmed = false): Promise<BoardToolResult> {
    const parsed = boardToolInput.safeParse(raw);
    if (!parsed.success) return result(null, 'failed', {}, { code: 'invalid_arguments', message: '参数不符合 whiteboards_v1 schema', retryable: false });
    const a = parsed.data, op = 'operationId' in a ? a.operationId : null;
    const id = 'documentId' in a ? a.documentId : a.action === 'create' ? a.operationId : undefined;
    const action = a.action === 'read' && a.source === 'draft' ? 'draft_read' : ['list', 'state', 'read', 'task_get', 'task_cancel', 'task_retry'].includes(a.action) ? 'read' : a.action === 'save' ? 'save' : a.action === 'create' ? 'create' : a.action === 'delete' ? 'delete' : a.action === 'export' ? 'export' : a.action === 'import' ? 'import' : 'edit';
    if (!allowed(a.projectId, action, id)) return result(op, 'failed', {}, { code: 'permission_denied', message: '需在宿主明确授权白板、项目、对象和动作。', retryable: true });
    const grant = authorize()!;
    let draftEffect = false;
    const sameGrant = () => authorize()?.generation === grant.generation && allowed(a.projectId, action, id);
    try {
      if (signal?.aborted) return result(op, 'cancelled');
      if (id && a.action !== 'create') { const s = workspace.get(id), saved = s ? null : await workspace.repository.load(id); if ((s ? s.document.projectId : saved ? saved.document.projectId : '__missing') !== a.projectId) throw Error('not_found'); }
      if (!sameGrant()) throw Error('permission_denied');
      if (a.action === 'list') {
        const data = await workspace.repository.list(a.projectId, a.trash, a.offset);
        if (!sameGrant()) throw Error('permission_denied'); return result(null, 'completed', { ...data, items: data.items.filter(x => grant.objects === 'all' || grant.objects.includes(x.id)) });
      }
      if (a.action === 'state') return result(null, 'completed', { snapshot: handlers.state(a.documentId) });
      if (a.action === 'read') { const data = await handlers.read(a.documentId, a.source, a.offset, a.limit, a.snapshot); if (!sameGrant()) throw Error('permission_denied'); return result(null, 'completed', data); }
      if (['task_get', 'task_cancel', 'task_retry'].includes(a.action)) {
        const task = await workspace.repository.task(op!);
        if (!task || task.principal !== grant.principalId || task.projectId !== a.projectId || !allowed(a.projectId, 'read', task.documentId ?? undefined)) throw Error('not_found');
        if (a.action === 'task_get') return boardToolOutput.parse(task.result);
        if (a.action === 'task_cancel') {
          if (running.has(op!)) return result(op, 'unknown', { message: '原操作正在提交；请查询原回执，不假回滚。' });
          const prior = boardToolOutput.parse(task.result); if (['committed', 'applied', 'completed'].includes(prior.state)) return prior;
          if (workspace.cancelFile && !await workspace.cancelFile(op!)) return result(op, 'unknown', { message: '原文件任务结果未确认，请重试原任务。' });
          approvals.delete(op!); const r = result(op, 'cancelled'); await workspace.repository.task(op!, { ...task, result: r }); return r;
        }
        const original = JSON.parse(task.request) as unknown; return run(original, signal);
      }
      if (!op || running.has(op)) throw Error('operation_in_progress');
      const canonical = JSON.stringify(a), prior = await workspace.repository.task(op);
      if (prior && (prior.principal !== grant.principalId || prior.projectId !== a.projectId || prior.request !== canonical)) throw Error('operation_reused');
      if (prior) {
        const previous = boardToolOutput.parse(prior.result); if (!['unknown', 'awaiting_user'].includes(previous.state)) return previous;
        if (prior.saveIntent) {
          const receipt = await workspace.repository.receipt(prior.saveIntent);
          if (!sameGrant()) throw Error('permission_denied');
          if (receipt) { const r = result(op, 'committed', { documentId: id, receipt }); await workspace.repository.task(op, { ...prior, result: r }); return r; }
        }
        // A draft patch has no independent durable engine receipt. Never replay
        // an uncertain edit/undo across a crash or failed journal write.
        if (previous.state === 'unknown' && ['edit', 'undo', 'redo'].includes(a.action)) return result(op, 'unknown', { documentId: id, snapshot: id ? handlers.state(id) : null }, { code: 'effect_unresolved', message: '原草稿操作回执未确认。请检查保留草稿或恢复检查点；不会重放不确定修改。', retryable: true });
      }
      const task: BoardTask = prior ?? { operationId: op, principal: grant.principalId, projectId: a.projectId, documentId: id ?? null, request: canonical, result: result(op, 'unknown') };
      if (['open', 'close', 'delete', 'import', 'export'].includes(a.action) && !confirmed) {
        const r = result(op, 'awaiting_user', { action: a.action, documentId: id, message: '请在图示白板的待确认任务中继续；文件仍由系统选择。' });
        await workspace.repository.task(op, { ...task, result: r }); approvals.set(op, { generation: grant.generation, input: a }); return r;
      }
      if (running.has(op)) throw Error('operation_in_progress');
      running.add(op);
      try {
        await workspace.repository.task(op, task);
        if (!sameGrant() || signal?.aborted) throw Error(signal?.aborted ? 'cancelled' : 'permission_denied');
        let r: BoardToolResult;
        if (a.action === 'create') {
          if (!allowed(a.projectId, 'read') || grant.objects !== 'all') throw Error('permission_denied');
          const existing = await workspace.repository.load(op);
          if (existing && !task.saveIntent) throw Error('operation_reused');
          const draft = workspace.get(op);
          if (draft && !task.saveIntent) {
            if (draft.pending?.value.kind !== 'create' || draft.document.title !== a.title || draft.document.projectId !== a.projectId) throw Error('operation_reused');
            task.saveIntent = draft.pending; await workspace.repository.task(op, task);
          }
          const s = workspace.get(op) ?? await workspace.create(a.projectId, a.title, op, false, sameGrant, async intent => { task.saveIntent = intent; await workspace.repository.task(op, task); });
          if (!task.saveIntent || s.sessionId !== task.saveIntent.value.sessionId) throw Error('unknown');
          if (s.phase !== 'saved' && !await workspace.save(op, 'save', sameGrant)) throw Error('unknown');
          const receipt = await workspace.repository.receipt(task.saveIntent); if (!receipt) throw Error('unknown');
          r = result(op, 'committed', { documentId: op, revision: receipt.revision, receipt });
        } else if (a.action === 'open') {
          if (!await workspace.open(a.documentId)) throw Error('draft_protected');
          r = result(op, 'completed', { snapshot: handlers.state(a.documentId) });
        } else if ('sessionId' in a) {
          const s = prior?.saveIntent ? workspace.get(a.documentId)! : handlers.assertBinding(a);
          if (!s) throw Error('stale_snapshot');
          if (a.action === 'edit') { const data = handlers.edit(a, a.commands, op); draftEffect = true; r = result(op, 'applied', { snapshot: data }); await workspace.checkpoint(a.documentId, { ...task, result: r }); }
          else if (a.action === 'undo' || a.action === 'redo') { if (!workspace.undo(a.documentId, a.action === 'redo')) throw Error('invalid_state'); draftEffect = true; r = result(op, 'applied', { snapshot: handlers.state(a.documentId) }); await workspace.checkpoint(a.documentId, { ...task, result: r }); }
          else if (a.action === 'save' || a.action === 'delete' || a.action === 'restore') {
            if (a.action === 'restore' && !s.deletedAt) throw Error('invalid_state');
            const intent = prior?.saveIntent ?? await boardIntent({ operationId: op, documentId: a.documentId, sessionId: a.sessionId, localVersion: a.localVersion, expectedRevision: a.expectedRevision, kind: s.revision === 0 ? 'create' : a.action === 'delete' ? 'trash' : a.action === 'restore' ? 'restore' : 'save', snapshot: s.document });
            if (!prior?.saveIntent) handlers.assertBinding(a);
            task.saveIntent = intent; await workspace.repository.task(op, task);
            const receipt = await workspace.saveFixed(intent, sameGrant);
            r = result(op, receipt ? 'committed' : 'unknown', { documentId: a.documentId, receipt });
          } else if (a.action === 'close') {
            if (!await workspace.close(a.documentId)) throw Error('draft_protected'); r = result(op, 'completed', { documentId: a.documentId });
          } else if (a.action === 'import' || a.action === 'export') {
            // A trusted UI callback owns native picker, snapshot generation and publication.
            const handler = fileAction ?? workspace.fileAction;
            if (!handler) throw Error('file_ui_unavailable');
            r = await handler(a, signal, sameGrant);
          } else throw Error('invalid_action');
        } else throw Error('invalid_arguments');
        if (!sameGrant()) return result(op, 'unknown', {}, { code: 'permission_denied', message: '授权变化；请重新授权并查询原任务。', retryable: true });
        await workspace.repository.task(op, { ...task, result: r }); return r;
      } finally { running.delete(op); }
    } catch (e) {
      const message = String(e).slice(0, 2000), code = draftEffect ? 'effect_unresolved' : message.replace(/^Error: /, '').split(':')[0]!.slice(0, 80);
      const r = result(op, draftEffect || code === 'unknown' ? 'unknown' : code === 'cancelled' ? 'cancelled' : 'failed', {}, { code, message, retryable: ['effect_unresolved', 'unknown', 'permission_denied', 'operation_in_progress'].includes(code) });
      // A rejected preflight has a definite no-effect receipt. Keep that original
      // result on retry; uncertain native writes or engine effects stay unknown.
      if (op && a.action === 'edit' && !draftEffect && sameGrant() && ['resource_denied', 'stale_snapshot', 'invalid_document', 'invalid_arguments', 'budget_exceeded', 'read_only', 'composition_active'].includes(code)) {
        try { const task = await workspace.repository.task(op); if (task?.principal === grant.principalId && task.request === JSON.stringify(a)) await workspace.repository.task(op, { ...task, result: r }); } catch { /* Retain the existing unresolved task if the journal is unavailable. */ }
      }
      return r;
    }
  }
  let fileAction: BoardFileHandler | undefined;
  return { run, pending: () => [...approvals].map(([operationId, v]) => ({ operationId, action: v.input.action, documentId: 'documentId' in v.input ? v.input.documentId : null })),
    confirm: async (id: string) => { const p = approvals.get(id); if (!p || authorize()?.generation !== p.generation) return result(id, 'failed', {}, { code: 'permission_denied', message: '请重新授权并重试原任务。', retryable: true }); const r = await run(p.input, undefined, true); if (r.state !== 'awaiting_user') approvals.delete(id); return r; },
    setFileAction: (handler: typeof fileAction) => { fileAction = handler; }, clear: () => approvals.clear() };
}
export type WhiteboardTool = ReturnType<typeof createWhiteboardTool>;
