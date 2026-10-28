import { z } from 'zod';
import { documentSchema } from './domain';
import type { MindmapWorkspace } from './workspace';
const input = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open'), mapId: z.string().min(1) }),
  ...(['status', 'cancel', 'close', 'retry'] as const).map((action) =>
    z.strictObject({ action: z.literal(action), mapId: z.string().min(1) }),
  ),
  z.strictObject({ action: z.literal('preview'), mapId: z.string().min(1), revision: z.number().int().positive() }),
  z.strictObject({ action: z.literal('request_restore'), mapId: z.string().min(1), previewToken: z.string() }),
  z.strictObject({ action: z.literal('confirm'), mapId: z.string().min(1), confirmationToken: z.string() }),
]);
const output = z.strictObject({
  revision: z.number().int().nonnegative(),
  savePhase: z.string(),
  version: z.literal(1),
  mapId: z.string().nullable(),
  phase: z.string(),
  list: z
    .object({
      mapId: z.string(),
      currentRevision: z.number().int(),
      items: z.array(z.object({ revision: z.number().int(), title: z.string(), createdAt: z.string() })),
    })
    .nullable(),
  preview: z
    .object({
      mapId: z.string(),
      revision: z.number().int(),
      currentRevision: z.number().int(),
      sessionId: z.string(),
      localVersion: z.number().int(),
      token: z.string(),
      createdAt: z.string(),
      document: documentSchema,
    })
    .nullable(),
  confirmationToken: z.string().nullable(),
  operationId: z.string().nullable(),
  notice: z.string(),
  error: z
    .object({
      code: z.enum([
        'permission_denied',
        'invalid_arguments',
        'unavailable',
        'confirmation_required',
        'stale_preview',
        'version_expired',
        'conflict',
        'unknown',
        'failed',
      ]),
      message: z.string(),
    })
    .nullable(),
});
/** Transport hosts supply map authorization and verify explicit human consent out of band.
 * A model-supplied confirmation token alone never grants consent. No transport is installed here. */
export function createMindmapVersionHistoryTools(
  workspace: MindmapWorkspace,
  authorize: () => readonly string[],
  humanConfirmed: (token: string) => boolean = () => false,
) {
  const history = workspace.versions;
  const status = (mapId: string | null, error: z.infer<typeof output>['error'] = null) => {
    const allowed = !!mapId && authorize().includes(mapId),
      h = history.store.getState();
    const visible = allowed && h.mapId === mapId;
    const message = visible ? h.error : null;
    const code = message?.startsWith('version_expired')
      ? 'version_expired'
      : message?.includes('conflict')
        ? 'conflict'
        : message?.startsWith('stale_preview')
          ? 'stale_preview'
          : 'failed';
    return output.parse({
      revision: allowed ? (workspace.get(mapId)?.revision ?? 0) : 0,
      savePhase: allowed ? (workspace.get(mapId)?.phase ?? 'unavailable') : 'unavailable',
      version: 1,
      mapId: allowed ? mapId : null,
      phase: visible ? h.phase : 'unavailable',
      list: visible ? h.list : null,
      preview: visible ? h.preview : null,
      confirmationToken: visible ? h.confirmation : null,
      operationId: allowed
        ? (workspace.get(mapId)?.pending?.value.operationId ?? (visible ? h.operationId : null))
        : null,
      notice: visible ? h.notice : '',
      error: error ?? (message ? { code, message } : null),
    });
  };
  const run = async (raw: unknown) => {
    const parsed = input.safeParse(raw);
    if (!parsed.success) return status(null, { code: 'invalid_arguments', message: parsed.error.message });
    const a = parsed.data;
    if (!authorize().includes(a.mapId))
      return status(null, { code: 'permission_denied', message: '需要此导图的历史访问授权' });
    if (workspace.get()?.document.id !== a.mapId)
      return status(a.mapId, { code: 'unavailable', message: '请先打开指定导图' });
    if (a.action === 'open') await history.open();
    else if (a.action === 'status') return status(a.mapId);
    else if (a.action === 'preview') await history.preview(a.revision);
    else if (a.action === 'cancel') history.cancel();
    else if (a.action === 'close') history.close();
    else if (a.action === 'retry') {
      const s = workspace.get()!;
      if (s.pending?.value.kind !== 'history')
        return status(a.mapId, { code: 'unavailable', message: '没有待核实的原恢复任务' });
      await workspace.save(a.mapId);
      if (workspace.get()!.phase !== 'saved')
        return status(a.mapId, {
          code: workspace.get()!.phase === 'conflict' ? 'conflict' : 'unknown',
          message: workspace.get()!.error ?? '原任务尚未确认；保留草稿',
        });
    } else if (a.action === 'request_restore') {
      if (!history.requestRestore(a.previewToken))
        return status(a.mapId, { code: 'stale_preview', message: history.restoreBlock() ?? '预览令牌已过期' });
      return status(a.mapId, {
        code: 'confirmation_required',
        message: '需要用户明确确认原版本恢复；宿主核验确认后继续原令牌',
      });
    } else if (a.action === 'confirm') {
      if (!humanConfirmed(a.confirmationToken))
        return status(a.mapId, { code: 'confirmation_required', message: '尚未收到可信的用户确认' });
      if (!(await history.confirm(a.confirmationToken)))
        return status(a.mapId, {
          code: 'unavailable',
          message: history.restoreBlock() ?? '恢复未完成；查询保存状态并重试原任务',
        });
    }
    return status(a.mapId);
  };
  return {
    run,
    async handle(method: string, params?: unknown) {
      if (method === 'tools/list')
        return {
          tools: [
            {
              name: 'mindmap_version_history',
              description:
                'v1 已保存导图版本列表、只读预览、需人工确认的新 revision 恢复，以及状态、取消读取、关闭浏览和原操作重试。取消不撤回已提交恢复。',
              inputSchema: z.toJSONSchema(input),
              outputSchema: z.toJSONSchema(output),
            },
          ],
        };
      if (method !== 'tools/call') throw Error('Method not found');
      const call = z.strictObject({ name: z.literal('mindmap_version_history'), arguments: z.unknown() }).parse(params);
      const result = await run(call.arguments);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        structuredContent: result,
        isError: result.error !== null,
      };
    },
  };
}
