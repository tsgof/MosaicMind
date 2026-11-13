import { z } from 'zod';
import { markdownSettings } from '../editor/markdownSettings';
import { backdropSchema, defaultBackdrop } from '../editor/markdownBackdrop';

// No paths, image bytes, or file-reading authority cross this interface. Import is a local picker action.
const editable = z.strictObject({ kind: backdropSchema.shape.kind.removeCatch(), color: backdropSchema.shape.color.removeCatch(),
  fit: backdropSchema.shape.fit.removeCatch(), position: backdropSchema.shape.position.removeCatch(),
  blur: backdropSchema.shape.blur.removeCatch(), tint: backdropSchema.shape.tint.removeCatch(),
  saturation: backdropSchema.shape.saturation.removeCatch(), brightness: backdropSchema.shape.brightness.removeCatch(), tone: backdropSchema.shape.tone.removeCatch() });
const stateSchema = z.strictObject({ sessionId: z.string().uuid(), version: z.number().int().nonnegative(), value: editable.extend({ hasImage: z.boolean() }),
  persistence: z.enum(['loading', 'saved', 'saving', 'error']) });
const guard = { operationId: z.string().uuid(), sessionId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() };
export const markdownBackdropTool = {
  name: 'markdown_backdrop_v1' as const,
  description: '查询、设置、恢复默认或重试保存当前窗口 Markdown 背景。需用户独立授予背景权限，笔记权限不授予此能力。修改需 get 返回的 sessionId/version 和稳定 operationId；同 ID 重试返回原结果。只操作已选本地图片的显示参数，不读取/传输图片、文件名或路径，不改正文。',
  input: z.discriminatedUnion('action', [z.strictObject({ action: z.literal('get') }),
    z.strictObject({ action: z.literal('change'), ...guard, patch: editable.partial().refine(value => Object.keys(value).length > 0) }),
    z.strictObject({ action: z.literal('reset'), ...guard }), z.strictObject({ action: z.literal('remove_image'), ...guard }), z.strictObject({ action: z.literal('retry'), ...guard })]),
  output: z.strictObject({ version: z.literal(1), operationId: z.string().uuid().nullable(),
    state: z.enum(['ok', 'applied', 'failed', 'cancelled']), snapshot: stateSchema.nullable(),
    error: z.strictObject({ code: z.enum(['permission_denied', 'conflict', 'cancelled', 'idempotency_conflict', 'capacity', 'storage', 'image_required']), message: z.string() }).nullable() }),
};
type Result = z.infer<typeof markdownBackdropTool.output>;
export interface BackdropGrant { principalId: string; generation: string }
const handlers = new WeakMap<typeof markdownSettings, ReturnType<typeof createHandler>>();
export function backdropHandler(settings = markdownSettings) {
  let handler = handlers.get(settings);
  if (!handler) { handler = createHandler(settings); handlers.set(settings, handler); }
  return handler;
}
function createHandler(settings: typeof markdownSettings) {
  const operations = new Map<string, { fingerprint: string; result: Promise<Result> }>();
  const snapshot = (): z.infer<typeof stateSchema> => {
    const state = settings.getState();
    return { sessionId: state.sessionId, version: state.version, value: { ...editable.strip().parse(state.value.backdrop), hasImage: state.value.backdrop.image !== null }, persistence: state.status };
  };
  return async (input: unknown, authorize: () => BackdropGrant | null, signal?: AbortSignal): Promise<Result> => {
    const args = markdownBackdropTool.input.parse(input), grant = authorize();
    const operationId = args.action === 'get' ? null : args.operationId;
    const fail = (code: NonNullable<Result['error']>['code'], message: string, disclose = false): Result => ({ version: 1, operationId, state: code === 'cancelled' ? 'cancelled' : 'failed', snapshot: disclose ? snapshot() : null, error: { code, message } });
    if (!grant) return fail('permission_denied', '请在连接面板独立授权 Markdown 背景；笔记授权不包含窗口设置。');
    await settings.getState().load();
    const current = authorize();
    if (!current || current.principalId !== grant.principalId || current.generation !== grant.generation) return fail('permission_denied', '背景授权已撤销，请重新授权。');
    if (signal?.aborted) return fail('cancelled', '提交前已取消。');
    if (args.action === 'get') return { version: 1, operationId: null, state: 'ok', snapshot: snapshot(), error: null };
    const key = grant.principalId + ':' + args.operationId, fingerprint = JSON.stringify(args);
    const prior = operations.get(key);
    if (prior) {
      if (prior.fingerprint !== fingerprint) return fail('idempotency_conflict', '相同 operationId 的参数不能改变。');
      const result = await prior.result;
      const after = authorize();
      return after?.principalId === grant.principalId && after.generation === grant.generation ? result : fail('permission_denied', '背景授权已撤销。');
    }
    if (operations.size >= 128) return fail('capacity', '本窗口背景操作额度已满，请使用本地面板或重启窗口后重新读取。');
    const state = settings.getState();
    if (state.sessionId !== args.sessionId || state.version !== args.expectedVersion) return fail('conflict', '背景设置已变化，请重新查询。', true);
    if (args.action === 'change' && args.patch.kind === 'image' && !state.value.backdrop.image) return fail('image_required', '请先在本地背景面板选择图片。', true);
    const task = (async (): Promise<Result> => {
      const pending = args.action === 'retry' ? state.retry() : state.change({ backdrop: args.action === 'reset' ? defaultBackdrop : args.action === 'remove_image'
        ? { ...state.value.backdrop, image: null, name: '' } : backdropSchema.parse({ ...state.value.backdrop, ...args.patch }) });
      const applied = snapshot(), receipt = await pending;
      return { version: 1, operationId, state: 'applied', snapshot: { ...applied, persistence: receipt.saved ? 'saved' : 'error' },
        error: receipt.saved ? null : { code: 'storage', message: '外观已应用，但保存失败。请查询当前设置并显式 retry；相同 operationId 只返回原结果。' } };
    })();
    operations.set(key, { fingerprint, result: task });
    const result = await task, after = authorize();
    if (!after || after.principalId !== grant.principalId || after.generation !== grant.generation) return fail('permission_denied', '背景授权已撤销；已开始的设置保存仍可能完成，重新授权后可用原 operationId 核实。');
    return markdownBackdropTool.output.parse(result);
  };
}
export const markdownBackdropDescriptor = () => ({ name: markdownBackdropTool.name, description: markdownBackdropTool.description,
  inputSchema: { ...z.toJSONSchema(markdownBackdropTool.input), type: 'object' }, outputSchema: { ...z.toJSONSchema(markdownBackdropTool.output), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
