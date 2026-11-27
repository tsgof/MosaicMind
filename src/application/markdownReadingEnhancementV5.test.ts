import { expect, it } from 'vitest';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { createMcpSession } from './mcp';
import { materialEnhancementHandler, markdownReadingEnhancementV4 } from './markdownReadingEnhancementV4';
import { adjustableEnhancementHandler, markdownReadingEnhancementV5 } from './markdownReadingEnhancementV5';

it('persists the full slider range and keeps old receipts readable without misrepresenting new values', async () => {
  let saved: unknown;
  const backend = { get: async <T>() => (saved ?? null) as T | null,
    set: async (_: string, value: unknown) => { saved = structuredClone(value); } };
  const settings = createMarkdownSettings(async () => backend);
  await settings.getState().load();
  const authorized = () => ({ principalId: 'grain', generation: 'one' });
  const old = materialEnhancementHandler(settings), next = adjustableEnhancementHandler(settings);
  const command = (kernel: number) => ({ action: 'change', operationId: crypto.randomUUID(),
    sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version, patch: { kind: 'grain', kernel } });
  const previous = command(5), original = await old(previous, authorized), patch = command(15);
  expect(markdownReadingEnhancementV4.input.safeParse(patch).success).toBe(false);
  for (const n of [1, 4, 16, 17, 5.5]) expect(markdownReadingEnhancementV5.input.safeParse(command(n)).success).toBe(false);
  expect((await next(patch, () => null)).error?.code).toBe('permission_denied');
  const abort = new AbortController(); abort.abort();
  expect((await next(patch, authorized, abort.signal)).state).toBe('cancelled');
  const mcp = createMcpSession({ run: async () => { throw Error('unused'); } }, { backdrop: { settings, authorize: authorized } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'grain-test', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain(markdownReadingEnhancementV5.name);
  expect(await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: markdownReadingEnhancementV5.name, arguments: patch } }))
    .toMatchObject({ result: { structuredContent: { version: 5, snapshot: { persistence: 'saved', value: { grainKernel: 15, enhancement: { mode: 'off' } } } } } });
  expect((await next(patch, authorized)).snapshot?.value.grainKernel).toBe(15);
  expect((await next({ ...patch, operationId: crypto.randomUUID() }, authorized)).error?.code).toBe('conflict');
  expect(await old(previous, authorized)).toEqual(original);
  expect(await old({ action: 'get' }, authorized)).toMatchObject({ snapshot: null, error: { code: 'conflict' } });
  expect((await old(command(3), authorized)).error?.code).toBe('conflict');
  const reopened = createMarkdownSettings(async () => backend);
  await reopened.getState().load();
  expect(reopened.getState().value.grainKernel).toBe(15);
  mcp.dispose();
});
