import { expect, it } from 'vitest';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { adaptiveEnhancementHandler, changeAdaptiveEnhancement, markdownReadingEnhancementV3, adaptiveEnhancementDescriptor } from './markdownReadingEnhancementV3';
import { readingEnhancementHandler, markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';
import { readingPlateHandler } from './markdownReadingPlateTool';
import { textHaloHandler } from './markdownTextHaloTool';
import { createMcpSession } from './mcp';
import type { BackdropGrant } from './markdownBackdropTool';
const grant = { principalId: 'glass-reader', generation: 'grant-1' };
const setup = () => {
  let saved: unknown = null, fail = false;
  const backend = { get: async <T,>() => saved as T, set: async (_: string, v: unknown) => { if (fail) throw Error('synthetic write failure'); saved = structuredClone(v); } };
  const settings = createMarkdownSettings(async () => backend), handler = adaptiveEnhancementHandler(settings);
  const command = (action = 'change') => ({ action, sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version, operationId: crypto.randomUUID(),
    ...(action === 'change' ? { patch: { kind: 'mode', mode: 'glass' } } : {}) });
  return { settings, handler, command, backend, fail: (v: boolean) => { fail = v; } };
};
it('persists only explicit glass preference, keeps legacy parameters, and restores after restart', async () => {
  const c = setup(); await c.settings.getState().load();
  expect(c.settings.getState().value.readingEnhancement.mode).toBe('off');
  const previous = c.settings.getState().value;
  await changeAdaptiveEnhancement(c.settings, { kind: 'mode', mode: 'glass' });
  const restored = createMarkdownSettings(async () => c.backend); await restored.getState().load();
  expect(restored.getState().value).toEqual({ ...previous, readingEnhancement: { ...previous.readingEnhancement, mode: 'glass' } });
  const result = await adaptiveEnhancementHandler(restored)({ action: 'get' }, () => grant);
  expect(result.snapshot?.value).toMatchObject({ enhancement: { mode: 'glass' }, hasImage: false, glass: { withoutImage: 'readable_plate' } });
});
it('keeps old contracts closed and rejects unrepresentable glass through their existing conflict path', async () => {
  const c = setup(); await c.settings.getState().load();
  const old = readingEnhancementHandler(c.settings), command = { ...c.command(), patch: { kind: 'mode', mode: 'blur' } };
  const receipt = await old(command, () => grant);
  await c.handler(c.command(), () => grant);
  expect(markdownReadingEnhancementTool.input.safeParse(c.command()).success).toBe(false);
  for (const handler of [old, readingPlateHandler(c.settings), textHaloHandler(c.settings)]) {
    expect(await handler({ action: 'get' }, () => grant)).toMatchObject({ state: 'failed', snapshot: null, error: { code: 'conflict' } });
    expect(await handler(c.command('reset'), () => grant)).toMatchObject({ state: 'failed', snapshot: null, error: { code: 'conflict' } });
  }
  expect(await old(command, () => grant)).toEqual(receipt);
  expect(c.settings.getState().value.readingEnhancement.mode).toBe('glass');
});
it('validates permission, CAS, cancellation, idempotency and failed persistence followed by explicit retry', async () => {
  const c = setup(); await c.settings.getState().load(); const command = c.command();
  expect((await c.handler(command, () => null)).error?.code).toBe('permission_denied');
  const abort = new AbortController(); abort.abort();
  expect((await c.handler(command, () => grant, abort.signal)).state).toBe('cancelled');
  c.fail(true); const receipt = await c.handler(command, () => grant);
  expect(receipt).toMatchObject({ version: 3, state: 'applied', error: { code: 'storage' }, snapshot: { persistence: 'error', value: { enhancement: { mode: 'glass' } } } });
  c.fail(false); expect(await c.handler(command, () => grant)).toEqual(receipt);
  expect((await c.handler({ ...command, patch: { kind: 'mode', mode: 'off' } }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.handler({ ...command, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  expect((await c.handler(c.command('retry'), () => grant)).snapshot?.persistence).toBe('saved');
  const restored = createMarkdownSettings(async () => c.backend); await restored.getState().load();
  expect((await adaptiveEnhancementHandler(restored)(c.command(), () => grant)).error?.code).toBe('conflict');
  for (const patch of [{ kind: 'mode', mode: 'liquid' }, { kind: 'mode', mode: 'glass', opacity: .5 }, { kind: 'glass', values: { strength: 50 } }]) {
    expect(markdownReadingEnhancementV3.input.safeParse({ ...c.command(), patch }).success).toBe(false);
  }
});
it('honors revocation during a pending save and reports late cancellation without inventing rollback', async () => {
  let finish!: () => void, begin!: () => void, active: BackdropGrant | null = grant;
  const began = new Promise<void>(resolve => { begin = resolve; });
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: () => new Promise<void>(resolve => { finish = resolve; begin(); }) }));
  await settings.getState().load(); const handler = adaptiveEnhancementHandler(settings);
  const command = { action: 'change', sessionId: settings.getState().sessionId, expectedVersion: 0, operationId: crypto.randomUUID(), patch: { kind: 'mode', mode: 'glass' } };
  const abort = new AbortController(), task = handler(command, () => active, abort.signal);
  await began; active = null; abort.abort(); finish();
  expect((await task).error?.code).toBe('permission_denied'); active = grant;
  expect((await handler(command, () => active)).snapshot?.value.enhancement.mode).toBe('glass');
});
it('discovers and runs v3 through MCP with output schema validation', async () => {
  const c = setup(); const mcp = createMcpSession({ run: async () => { throw Error('unused'); } }, { backdrop: { settings: c.settings, authorize: () => grant } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'glass-test', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain('markdown_reading_enhancement_v3');
  const result = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: markdownReadingEnhancementV3.name, arguments: c.command() } });
  expect(result).toMatchObject({ result: { isError: false, structuredContent: { version: 3, state: 'applied', snapshot: { value: { enhancement: { mode: 'glass' } } } } } });
  expect(adaptiveEnhancementDescriptor()).toMatchSnapshot(); mcp.dispose();
});
