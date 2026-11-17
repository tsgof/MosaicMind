import { expect, it } from 'vitest';
import { createMarkdownSettings, appearanceSchema } from '../editor/markdownSettings';
import { glassClarityHandler, markdownGlassClarityTool, glassClarityDescriptor } from './markdownGlassClarityTool';
import { adaptiveEnhancementHandler } from './markdownReadingEnhancementV3';
import { createMcpSession } from './mcp';
import type { BackdropGrant } from './markdownBackdropTool';

const grant = { principalId: 'clarity', generation: '1' };
const setup = () => {
  let stored: unknown = { readingEnhancement: { mode: 'glass' } }, fail = false;
  const backend = { get: async <T,>() => stored as T, set: async (_: string, v: unknown) => { if (fail) throw Error('write failed'); stored = structuredClone(v); } };
  const settings = createMarkdownSettings(async () => backend), run = glassClarityHandler(settings);
  const command = (clarity: number) => ({ action: 'change', operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId,
    expectedVersion: settings.getState().version, patch: { clarity } });
  return { settings, run, command, backend, fail: (v: boolean) => { fail = v; } };
};
it('retains old automatic visuals and independently restores clarity without changing any mode or old tool output', async () => {
  for (const glassClarity of [undefined, -1, 101, .5, '10', null]) expect(appearanceSchema.parse({ glassClarity }).glassClarity).toBe(50);
  const c = setup(); await c.settings.getState().load();
  const old = (await adaptiveEnhancementHandler(c.settings)({ action: 'get' }, () => grant)).snapshot!.value;
  const receipt = await c.run(c.command(100), () => grant);
  expect(receipt).toMatchObject({ state: 'applied', snapshot: { persistence: 'saved', value: { clarity: 100, enabled: true, hasImage: false } } });
  expect((await adaptiveEnhancementHandler(c.settings)({ action: 'get' }, () => grant)).snapshot!.value).toEqual(old);
  const restored = createMarkdownSettings(async () => c.backend); await restored.getState().load();
  expect(restored.getState().value).toEqual(c.settings.getState().value);
  expect((await glassClarityHandler(restored)(c.command(0), () => grant)).error?.code).toBe('conflict');
  const { patch: _, ...reset } = c.command(0); void _;
  expect((await c.run({ ...reset, action: 'reset' }, () => grant)).snapshot?.value.clarity).toBe(50);
});
it('enforces authorization, cancellation, CAS, stable receipts and persistence failure/retry', async () => {
  const c = setup(); await c.settings.getState().load(); const command = c.command(0);
  expect((await c.run(command, () => null)).error?.code).toBe('permission_denied');
  const abort = new AbortController(); abort.abort(); expect((await c.run(command, () => grant, abort.signal)).state).toBe('cancelled');
  c.fail(true); const receipt = await c.run(command, () => grant);
  expect(receipt).toMatchObject({ state: 'applied', error: { code: 'storage' }, snapshot: { persistence: 'error', value: { clarity: 0 } } });
  c.fail(false); expect(await c.run(command, () => grant)).toEqual(receipt);
  expect((await c.run({ ...command, patch: { clarity: 1 } }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.run({ ...command, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  const { patch: _, ...retry } = c.command(0); void _;
  expect((await c.run({ ...retry, action: 'retry' }, () => grant)).snapshot?.persistence).toBe('saved');
  for (const clarity of [-1, 101, 1.5, '50', NaN]) expect(markdownGlassClarityTool.input.safeParse(c.command(clarity as number)).success).toBe(false);
  expect(markdownGlassClarityTool.input.safeParse({ ...c.command(50), patch: { clarity: 50, mode: 'glass' } }).success).toBe(false);
});
it('discovers a separate strict tool and updates the authoritative UI settings through MCP', async () => {
  const c = setup(); const mcp = createMcpSession({ run: async () => { throw Error('unused'); } }, { backdrop: { settings: c.settings, authorize: () => grant } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'clarity', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain(markdownGlassClarityTool.name);
  const result = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: markdownGlassClarityTool.name, arguments: c.command(0) } });
  expect(result).toMatchObject({ result: { structuredContent: { state: 'applied', snapshot: { value: { clarity: 0 } } } } });
  expect(c.settings.getState().value.glassClarity).toBe(0);
  expect(glassClarityDescriptor()).toMatchSnapshot(); mcp.dispose();
});
it('withholds a pending save after revocation and retains its receipt without pretending late cancellation rolls back', async () => {
  let finish!: () => void, start!: () => void, active: BackdropGrant | null = grant;
  const began = new Promise<void>(resolve => { start = resolve; });
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: () => new Promise<void>(resolve => { finish = resolve; start(); }) }));
  await settings.getState().load(); const run = glassClarityHandler(settings);
  const args = { action: 'change', operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId, expectedVersion: 0, patch: { clarity: 10 } };
  const abort = new AbortController(), task = run(args, () => active, abort.signal);
  await began; active = null; abort.abort(); finish();
  expect(await task).toMatchObject({ snapshot: null, error: { code: 'permission_denied' } });
  active = grant; expect((await run(args, () => active)).snapshot?.value.clarity).toBe(10);
});
