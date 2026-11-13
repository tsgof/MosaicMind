import { expect, it, vi } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import { z } from 'zod';
import { createMcpSession } from './mcp';
import { resultSchema, type ApplicationResult } from './contracts';
import { MCP_FRAME_BYTES } from './mcpFrame';
const base = (): ApplicationResult => ({ version: 1, correlationId: crypto.randomUUID(), operationId: null, state: 'queried', noteId: null, sessionId: null, localVersion: null, revision: null, data: {}, error: null });
async function connect(run: (name: string, raw: unknown, signal?: AbortSignal) => Promise<ApplicationResult>) {
  const session = createMcpSession({ run }, { markdownFormatting: true });
  const rpc = (id: string | number, method: string, params?: unknown) => session.handle({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
  await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'self report', version: '1' } });
  await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return { session, rpc };
}
it('defaults omitted arguments to an object, leaves explicit null invalid, and keeps discovery within the complete frame budget', async () => {
  const run = vi.fn(async () => base()); const { rpc } = await connect(run);
  await rpc(2, 'tools/call', { name: 'notes_state' }); expect(run.mock.calls[0]).toEqual(['notes_state', {}, expect.any(AbortSignal)]);
  await rpc(3, 'tools/call', { name: 'notes_state', arguments: null }); expect(run.mock.calls[1]).toEqual(['notes_state', null, expect.any(AbortSignal)]);
  const tools = await rpc(4, 'tools/list');
  expect(tools).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'mindmaps_read', outputSchema: expect.objectContaining({ type: 'object' }) })]) } });
  expect(new TextEncoder().encode(JSON.stringify(tools) + '\n').length).toBeLessThanOrEqual(MCP_FRAME_BYTES);
  const payload = tools && typeof tools === 'object' && 'result' in tools ? tools.result : null;
  const discovered = z.object({ tools: z.array(z.object({ outputSchema: z.record(z.string(), z.unknown()) })) }).parse(payload);
  const ajv = new Ajv2020({ strict: false });
  for (const tool of discovered.tools) {
    expect(tool.outputSchema?.type).toBe('object'); expect(() => ajv.compile(tool.outputSchema!)).not.toThrow();
  }

});
it('returns correlated sanitized internal errors for rejected execution and invalid committed output', async () => {
  const run = vi.fn(async (): Promise<ApplicationResult> => { throw Error('private body C:/secret key'); }); const { rpc } = await connect(run);
  const failed = await rpc('correlated', 'tools/call', { name: 'notes_state', arguments: {} });
  expect(failed).toMatchObject({ jsonrpc: '2.0', id: 'correlated', error: { code: -32603 } });
  expect(JSON.stringify(failed)).not.toContain('secret');
  run.mockResolvedValueOnce({ ...base(), operationId: crypto.randomUUID(), state: 'committed' });
  expect(await rpc('invalid-output', 'tools/call', { name: 'notes_save' })).toMatchObject({ id: 'invalid-output', error: { code: -32603 } });
});
it('rejects duplicate in-flight IDs and delivers cancellation during a blocked request; disposed sessions do not start new work', async () => {
  let signal: AbortSignal | undefined, finish!: (r: ApplicationResult) => void;
  const run = vi.fn((_name: string, _raw: unknown, s?: AbortSignal) => { signal = s; return new Promise<ApplicationResult>(resolve => { finish = resolve; }); });
  const { session, rpc } = await connect(run);
  const pending = rpc(5, 'tools/call', { name: 'notes_state', arguments: {} });
  expect(await rpc(5, 'tools/call', { name: 'notes_state', arguments: {} })).toMatchObject({ id: 5, error: { code: -32600 } });
  expect(await session.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 5 } })).toBeNull();
  expect(signal?.aborted).toBe(true); session.dispose(); finish({ ...base(), state: 'cancelled' }); await pending;
  expect(await rpc(6, 'tools/call', { name: 'notes_state' })).toMatchObject({ error: { code: -32603 } }); expect(run).toHaveBeenCalledTimes(1);
  expect(await session.handle({ jsonrpc: '2.0', method: 'unknown/notification' })).toBeNull();
  for (const raw of [[], null, { jsonrpc: '2.0', id: null, method: 'ping' }, { jsonrpc: '2.0', id: {}, method: 'ping' }]) expect(await session.handle(raw)).toMatchObject({ id: null, error: { code: -32600 } });
});
it('requires state/error agreement and an actual matching receipt for committed output', () => {
  const operationId = crypto.randomUUID(), noteId = crypto.randomUUID();
  expect(resultSchema.safeParse({ ...base(), state: 'unknown' }).success).toBe(false);
  expect(resultSchema.safeParse({ ...base(), state: 'committed', operationId, noteId, revision: 1, data: { receipt: { operationId: crypto.randomUUID(), noteId, revision: 1 } } }).success).toBe(false);
});
