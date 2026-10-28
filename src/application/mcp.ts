import { z } from 'zod';
import { descriptions, requests, resultSchema, type CommandName } from './contracts';
import type { createApplicationService } from './service';

const messageSchema = z.strictObject({ jsonrpc: z.literal('2.0'), id: z.union([z.string().max(128), z.number().int()]).optional(),
  method: z.string().max(128), params: z.unknown().optional() });
const callSchema = z.strictObject({ name: z.enum(Object.keys(requests) as [CommandName, ...CommandName[]]), arguments: z.unknown(),
  _meta: z.record(z.string(), z.unknown()).optional() });
const metadata = { _meta: z.record(z.string(), z.unknown()).optional() };
/** Deliberately pinned to the audited 2025-06-18 lifecycle; optional protocol tasks/resources are not advertised. */
export function createMcpSession(service: ReturnType<typeof createApplicationService>) {
  let phase: 'new' | 'initializing' | 'ready' = 'new';
  const tools = Object.entries(requests).map(([name, schema]) => ({ name, description: descriptions[name as CommandName],
    inputSchema: z.toJSONSchema(schema), outputSchema: z.toJSONSchema(resultSchema),
    annotations: { readOnlyHint: ['notes_list', 'notes_read', 'operations_get'].includes(name), destructiveHint: name === 'notes_patch', idempotentHint: !['notes_open'].includes(name), openWorldHint: false } }));
  const handle = async (raw: unknown): Promise<unknown | null> => {
    const parsed = messageSchema.safeParse(raw);
    if (!parsed.success) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    const m = parsed.data;
    const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
    if (m.id === undefined) {
      if (m.method === 'notifications/initialized' && phase === 'initializing') phase = 'ready';
      // Cancellation is advisory. Disconnect/cancel must never pretend to roll back a commit.
      return null;
    }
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
    const result = await service.run(call.data.name, call.data.arguments);
    return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
  };
  return { handle };
}
