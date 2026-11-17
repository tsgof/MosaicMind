import { expect, it } from 'vitest';
import { createMarkdownSettings, appearanceSchema } from '../editor/markdownSettings';
import { imageThemeHandler, imageThemeTool, imageThemeDescriptor } from './imageThemeTool';
import { createMcpSession } from './mcp';
import { glassClarityHandler } from './markdownGlassClarityTool';

const grant = { principalId: 'theme', generation: '1' };
const setup = () => {
  let stored: unknown = null, fail = false;
  const backend = { get: async <T,>() => stored as T, set: async (_: string, v: unknown) => { if (fail) throw Error('synthetic'); stored = structuredClone(v); } };
  const settings = createMarkdownSettings(async () => backend), run = imageThemeHandler(settings);
  const command = () => ({ action: 'change', operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId,
    expectedVersion: settings.getState().version, patch: { kind: 'settings', value: { enabled: true, seed: '#bb2244' } } });
  return { backend, settings, run, command, fail: (v: boolean) => { fail = v; } };
};
it('migrates older settings and restores explicit settings without expanding frozen tools', async () => {
  expect(appearanceSchema.parse({}).imageTheme).toEqual({ enabled: true, seed: null });
  const c = setup(); await c.settings.getState().load();
  const old = await glassClarityHandler(c.settings)({ action: 'get' }, () => grant);
  expect((await c.run(c.command(), () => grant)).snapshot?.value.settings.seed).toBe('#bb2244');
  const restored = createMarkdownSettings(async () => c.backend); await restored.getState().load();
  expect(restored.getState().value.imageTheme).toEqual(c.settings.getState().value.imageTheme);
  expect((await glassClarityHandler(c.settings)({ action: 'get' }, () => grant)).snapshot?.value).toEqual(old.snapshot?.value);
  expect((await imageThemeHandler(restored)(c.command(), () => grant)).error?.code).toBe('conflict');
});
it('enforces permission, precommit cancellation, version, idempotency, persistence failure and retry', async () => {
  const c = setup(); await c.settings.getState().load(); const command = c.command();
  expect((await c.run(command, () => null)).error?.code).toBe('permission_denied');
  const abort = new AbortController(); abort.abort(); expect((await c.run(command, () => grant, abort.signal)).state).toBe('cancelled');
  c.fail(true); const receipt = await c.run(command, () => grant);
  expect(receipt).toMatchObject({ state: 'applied', error: { code: 'storage' }, snapshot: { value: { settings: { seed: '#bb2244' } } } });
  c.fail(false); expect(await c.run(command, () => grant)).toEqual(receipt);
  expect((await c.run({ ...command, patch: { kind: 'cancel' } }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.run({ ...command, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  const { patch: _, ...retry } = c.command(); void _;
  expect((await c.run({ ...retry, action: 'retry' }, () => grant)).snapshot?.persistence).toBe('saved');
  expect((await c.run({ ...c.command(), patch: { kind: 'cancel' } }, () => grant)).snapshot?.value.computation.status).toBe('cancelled');
  for (const seed of ['red', '#123', 'url(x)', 1]) expect(imageThemeTool.input.safeParse({ ...c.command(), patch: { kind: 'settings', value: { enabled: true, seed } } }).success).toBe(false);
});
it('discovers and runs the independent tool through MCP and validates the result schema', async () => {
  const c = setup(), mcp = createMcpSession({ run: async () => { throw Error('unused'); } }, { backdrop: { settings: c.settings, authorize: () => grant } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'theme', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain(imageThemeTool.name);
  const response = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: imageThemeTool.name, arguments: c.command() } });
  expect(response).toMatchObject({ result: { structuredContent: { state: 'applied', snapshot: { value: { settings: { seed: '#bb2244' } } } } } });
  expect(imageThemeDescriptor()).toMatchSnapshot(); mcp.dispose();
});
