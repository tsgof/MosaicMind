import { z } from 'zod';
import { toolContent } from './mcpFrame';
import { commandRegistry, requests, resultSchema, type CommandName } from './contracts';
import type { createApplicationService } from './service';

const messageSchema = z.strictObject({ jsonrpc: z.literal('2.0'), id: z.union([z.string().max(128), z.number().int()]).optional(),
  method: z.string().max(128), params: z.unknown().optional() });
const callSchema = z.strictObject({ name: z.enum(Object.keys(requests) as [CommandName, ...CommandName[]]), arguments: z.unknown().optional(),
  _meta: z.record(z.string(), z.unknown()).optional() });
const metadata = { _meta: z.record(z.string(), z.unknown()).optional() };
/** Deliberately pinned to the audited 2025-06-18 lifecycle; optional protocol tasks/resources are not advertised. */
export function createMcpSession(service: Pick<ReturnType<typeof createApplicationService>, 'run'>) {
  let closed = false;
  let phase: 'new' | 'initializing' | 'ready' = 'new';
  const inflight = new Map<string | number, AbortController>();
  const tools = Object.entries(commandRegistry).map(([name, entry]) => ({ name, description: entry.description,
    inputSchema: z.toJSONSchema(entry.input), outputSchema: { ...z.toJSONSchema(entry.output, { reused: 'ref' }), type: 'object' }, annotations: entry.annotations }));
  const handle = async (raw: unknown): Promise<unknown | null> => {
    const parsed = messageSchema.safeParse(raw);
    if (!parsed.success) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    const m = parsed.data;
    const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
    if (m.id === undefined) {
      if (m.method === 'notifications/initialized' && phase === 'initializing' && z.strictObject(metadata).safeParse(m.params ?? {}).success) phase = 'ready';
      if (m.method === 'notifications/cancelled') {
        const p = z.strictObject({ ...metadata, requestId: z.union([z.string().max(128), z.number().int()]), reason: z.string().max(1024).optional() }).safeParse(m.params);
        if (p.success) inflight.get(p.data.requestId)?.abort();
      }
      return null;
    }
    if (closed) return error(-32603, 'Session closed; reconnect and authorize again');
    if (inflight.has(m.id)) return error(-32600, 'Duplicate in-flight request ID');
    if (m.method === 'initialize') {
      if (phase !== 'new') return error(-32600, 'Already initialized');
      const args = z.object({ ...metadata, protocolVersion: z.string(), capabilities: z.object({}).loose(), clientInfo: z.object({ name: z.string().max(200), version: z.string().max(100) }).loose() }).strict().safeParse(m.params);
      if (!args.success) return error(-32602, 'Invalid initialization parameters');
      phase = 'initializing';
      return ok({ protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'MosaicMind', version: '0.1.1' }, instructions: 'Local transport does not imply local data use by the client. Grants and approvals are managed in the MosaicMind window.' });
    }
    if (m.method === 'ping') return z.strictObject(metadata).safeParse(m.params ?? {}).success ? ok({}) : error(-32602, 'Invalid ping parameters');
    if (m.method === 'server/discover') return error(-32601, 'Modern discovery lifecycle not supported; use initialize');
    if (phase !== 'ready') return error(-32002, 'Initialization incomplete');
    if (m.method === 'tools/list') {
      const p = z.strictObject({ ...metadata, cursor: z.string().optional() }).safeParse(m.params ?? {});
      if (!p.success || p.data.cursor) return error(-32602, 'Invalid cursor');
      return ok({ tools });
    }
    if (m.method !== 'tools/call') return error(-32601, 'Method not found');
    const call = callSchema.safeParse(m.params);
    if (!call.success) return error(-32602, 'Invalid tool call');
    if (inflight.size >= 16) return error(-32000, 'Request budget exceeded');
    const controller = new AbortController(); inflight.set(m.id, controller);
    try {
      const result = resultSchema.parse(commandRegistry[call.data.name]!.output.parse(await service.run(call.data.name, call.data.arguments === undefined ? {} : call.data.arguments, controller.signal)));
      return ok(toolContent(result));
    } catch {
      return error(-32603, 'Internal error; a write may have committed. Query the original operationId.');
    } finally { inflight.delete(m.id); }
  };
  return { handle, dispose: () => { closed = true; for (const c of inflight.values()) c.abort(); inflight.clear(); } };
}
