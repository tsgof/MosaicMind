import { z } from 'zod';
import type { MindmapWorkspace } from './workspace';
const request = z.number().int().nonnegative();
const input = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open'), mapId: z.string().min(1) }),
  z.strictObject({
    action: z.literal('query'),
    requestId: request,
    query: z.string().max(4096),
    notes: z.boolean(),
    caseSensitive: z.boolean(),
  }),
  z.strictObject({ action: z.literal('status'), offset: z.number().int().min(0).default(0) }),
  z.strictObject({ action: z.literal('activate'), requestId: request, index: z.number().int().nonnegative() }),
  ...(['cancel', 'close', 'retry'] as const).map((action) =>
    z.strictObject({ action: z.literal(action), requestId: request }),
  ),
]);
const output = z.strictObject({
  version: z.literal(1),
  mapId: z.string().nullable(),
  sessionId: z.string().nullable(),
  localVersion: request,
  requestId: request,
  phase: z.string(),
  total: request,
  processed: request,
  active: z.number().int(),
  results: z.array(z.strictObject({ topicId: z.string(), name: z.string(), index: request })),
  error: z
    .strictObject({
      code: z.enum(['permission_denied', 'invalid_arguments', 'stale_request', 'unavailable', 'failed']),
      message: z.string(),
    })
    .nullable(),
});
/** Standard MCP method adapter. A transport host supplies map-scoped user authorization out of band. */
export function createMindmapSearchTools(workspace: MindmapWorkspace, authorize: () => readonly string[]) {
  const search = workspace.search;
  const status = (offset = 0, error: z.infer<typeof output>['error'] = null) => {
    const s = search.store.getState(),
      allowed = !!s.mapId && authorize().includes(s.mapId);
    const byId = new Map(allowed ? workspace.get(s.mapId)?.document.topics.map((t) => [t.id, t.text]) : []);
    return output.parse({
      version: 1,
      mapId: allowed ? s.mapId : null,
      sessionId: allowed ? s.sessionId : null,
      localVersion: allowed ? s.version : 0,
      requestId: allowed ? s.requestId : 0,
      phase: allowed ? s.phase : 'unavailable',
      total: allowed ? s.ids.length : 0,
      processed: allowed ? s.processed : 0,
      active: allowed ? s.active : -1,
      results: allowed
        ? s.ids
            .slice(offset, offset + 100)
            .map((topicId, i) => ({ topicId, name: byId.get(topicId) ?? '', index: offset + i }))
        : [],
      error: error ?? (allowed && s.error ? { code: 'failed', message: s.error } : null),
    });
  };
  const run = (raw: unknown) => {
    const parsed = input.safeParse(raw),
      current = search.store.getState();
    const mapId = parsed.success && parsed.data.action === 'open' ? parsed.data.mapId : current.mapId;
    if (!mapId || !authorize().includes(mapId))
      return status(0, { code: 'permission_denied', message: '需要此导图的搜索授权' });
    if (!parsed.success) return status(0, { code: 'invalid_arguments', message: parsed.error.message });
    const args = parsed.data;
    if ('requestId' in args && args.requestId !== current.requestId)
      return status(0, { code: 'stale_request', message: '查询已过期，请读取原会话当前状态' });
    if (args.action === 'open') {
      if (workspace.get()?.document.id !== args.mapId || !search.open())
        return status(0, { code: 'unavailable', message: '请先打开指定导图并完成 IME 输入' });
    } else if (args.action === 'status') return status(args.offset);
    else if (args.action === 'activate') {
      if (!search.activate(args.index, args.requestId))
        return status(0, { code: 'unavailable', message: '结果不可定位；等待搜索完成或结束主题编辑' });
    } else if (args.action === 'query')
      search.query(args.query, { notes: args.notes, caseSensitive: args.caseSensitive });
    else if (args.action === 'retry') search.query(current.query);
    else if (args.action === 'cancel') search.cancel();
    else search.close();
    return status();
  };
  return {
    run,
    async handle(method: string, params?: unknown) {
      if (method === 'tools/list')
        return {
          tools: [
            {
              name: 'mindmap_search',
              description:
                'v1 图内字面子串搜索，默认主题文字、忽略大小写；可包含备注。可取消、查询进度、重试、分页结果和按原 requestId 定位。会话临时展开，不写正文/折叠/撤销，不变更多选或关系选择。定位要求结束主题编辑。',
              inputSchema: z.toJSONSchema(input),
              outputSchema: z.toJSONSchema(output),
            },
          ],
        };
      if (method !== 'tools/call') throw Error('Method not found');
      const call = z.strictObject({ name: z.literal('mindmap_search'), arguments: z.unknown() }).parse(params);
      const result = run(call.arguments);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        structuredContent: result,
        isError: result.error !== null,
      };
    },
  };
}
