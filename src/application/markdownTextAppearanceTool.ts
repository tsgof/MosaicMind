import { z } from 'zod';
import { markdownSettings } from '../editor/markdownSettings';
import { hexColorSchema } from '../editor/markdownBackdrop';
import type { BackdropGrant } from './markdownBackdropTool';

const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
const snapshotSchema = z.strictObject({ sessionId: z.string().uuid(), version: z.number().int().nonnegative(),
  color: hexColorSchema.nullable(), persistence: z.enum(['loading', 'saved', 'saving', 'error']) });
export const markdownTextAppearanceTool = {
  name: 'markdown_text_appearance_v1' as const,
  description: '查询、设置、恢复或重试保存本窗口所有 Markdown 的默认正文颜色；不改正文和局部文字格式。需独立文字外观授权。使用 get 的 sessionId/version 及稳定 operationId，重试同 ID 返回原回执。',
  input: z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
    z.strictObject({ action: z.literal('change'), ...guard, color: hexColorSchema }),
    z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]),
  output: z.strictObject({ version: z.literal(1), operationId: z.string().uuid().nullable(),
    state: z.enum(['ok', 'applied', 'failed', 'cancelled']), snapshot: snapshotSchema.nullable(),
    error: z.strictObject({ code: z.enum(['permission_denied', 'conflict', 'cancelled', 'idempotency_conflict', 'capacity', 'storage']), message: z.string() }).nullable() }),
};
type Result = z.infer<typeof markdownTextAppearanceTool.output>;
const handlers = new WeakMap<typeof markdownSettings, ReturnType<typeof createHandler>>();
export function textAppearanceHandler(settings = markdownSettings) {
  let handler = handlers.get(settings);
  if (!handler) { handler = createHandler(settings); handlers.set(settings, handler); }
  return handler;
}
function createHandler(settings: typeof markdownSettings) {
  const operations = new Map<string, { fingerprint: string; result: Promise<Result> }>();
  const snapshot = (): z.infer<typeof snapshotSchema> => {
    const state = settings.getState();
    return { sessionId: state.sessionId, version: state.version, color: state.value.textColor, persistence: state.status };
  };
  return async (input: unknown, authorize: () => BackdropGrant | null, signal?: AbortSignal): Promise<Result> => {
    const args = markdownTextAppearanceTool.input.parse(input), grant = authorize();
    const operationId = args.action === 'get' ? null : args.operationId;
    const allowed = () => { const current = authorize(); return !!grant && current?.principalId === grant.principalId && current?.generation === grant.generation; };
    const fail = (code: NonNullable<Result['error']>['code'], message: string, disclose = false): Result => ({ version: 1, operationId,
      state: code === 'cancelled' ? 'cancelled' : 'failed', snapshot: disclose ? snapshot() : null, error: { code, message } });
    if (!grant) return fail('permission_denied', '请独立授权 Markdown 默认文字外观。');
    await settings.getState().load();
    if (!allowed()) return fail('permission_denied', '文字外观授权已撤销。');
    if (signal?.aborted) return fail('cancelled', '提交前已取消。');
    if (args.action === 'get') return { version: 1, operationId: null, state: 'ok', snapshot: snapshot(), error: null };
    const key = grant.principalId + ':' + args.operationId, fingerprint = JSON.stringify(args), prior = operations.get(key);
    if (prior) {
      if (prior.fingerprint !== fingerprint) return fail('idempotency_conflict', '相同 operationId 的参数不能改变。');
      const result = await prior.result;
      return allowed() ? result : fail('permission_denied', '文字外观授权已撤销。');
    }
    if (operations.size >= 128) return fail('capacity', '本窗口操作额度已满，请使用本地面板或重启窗口。');
    const state = settings.getState();
    if (state.sessionId !== args.sessionId || state.version !== args.expectedVersion) return fail('conflict', '外观已变化，请重新查询。', true);
    const task = (async (): Promise<Result> => {
      const pending = args.action === 'retry' ? state.retry() : state.change({ textColor: args.action === 'reset' ? null : args.color });
      const applied = snapshot(), receipt = await pending;
      return { version: 1, operationId, state: 'applied', snapshot: { ...applied, persistence: receipt.saved ? 'saved' : 'error' },
        error: receipt.saved ? null : { code: 'storage', message: '颜色已应用，保存失败。请查询后显式 retry；同 ID 返回原回执。' } };
    })();
    operations.set(key, { fingerprint, result: task });
    const result = await task;
    return allowed() ? markdownTextAppearanceTool.output.parse(result) : fail('permission_denied', '授权已撤销；已开始的保存仍可能完成，重新授权后可用原 operationId 核实。');
  };
}
export const markdownTextAppearanceDescriptor = () => ({ name: markdownTextAppearanceTool.name, description: markdownTextAppearanceTool.description,
  inputSchema: { ...z.toJSONSchema(markdownTextAppearanceTool.input), type: 'object' }, outputSchema: { ...z.toJSONSchema(markdownTextAppearanceTool.output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
