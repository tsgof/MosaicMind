import { expect, it } from 'vitest';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { createMcpSession } from './mcp';
import { adaptiveEnhancementHandler, markdownReadingEnhancementV3 } from './markdownReadingEnhancementV3';
import { materialEnhancementHandler, markdownReadingEnhancementV4 } from './markdownReadingEnhancementV4';

it('runs the v4 material and kernel through authorization, persistence, CAS, and frozen v3 compatibility', async () => {
  let saved: unknown, fail = false;
  const backend = { get: async <T>() => saved as T ?? null,
    set: async (_: string, value: unknown) => { if (fail) throw Error('synthetic failure'); saved = structuredClone(value); } };
  const settings = createMarkdownSettings(async () => backend);
  await settings.getState().load();
  const grant = { principalId: 'test-grain', generation: 'test-generation' };
  const auth = () => grant, handler = materialEnhancementHandler(settings);
  const guard = () => ({ operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId,
    expectedVersion: settings.getState().version });
  const command = (patch: unknown) => ({ action: 'change', ...guard(), patch });
  const old = adaptiveEnhancementHandler(settings), before = command({ kind: 'mode', mode: 'glass' });
  const oldReceipt = await old(before, auth);
  const grain = command({ kind: 'mode', mode: 'grain' });
  expect((await handler(grain, () => null)).error?.code).toBe('permission_denied');
  const abort = new AbortController(); abort.abort();
  expect((await handler(grain, auth, abort.signal)).error?.code).toBe('cancelled');
  expect(markdownReadingEnhancementV3.input.safeParse(grain).success).toBe(false);
  expect((await handler(grain, auth)).snapshot?.value).toMatchObject({ enhancement: { mode: 'grain' }, grainKernel: 3 });
  expect(await old(before, auth)).toEqual(oldReceipt);
  expect(await old({ action: 'get' }, auth)).toMatchObject({ snapshot: null, error: { code: 'conflict' } });
  expect(await old(command({ kind: 'mode', mode: 'off' }), auth)).toMatchObject({ snapshot: null, error: { code: 'conflict' } });
  const next = command({ kind: 'grain', kernel: 5 });
  const invalid = { ...next, patch: { kind: 'grain', kernel: 7 } };
  expect(markdownReadingEnhancementV4.input.safeParse(invalid).success).toBe(false);
  fail = true;
  const receipt = await handler(next, auth);
  expect(receipt).toMatchObject({ error: { code: 'storage' }, snapshot: { value: { enhancement: { mode: 'grain' }, grainKernel: 5 } } });
  expect(await handler(next, auth)).toEqual(receipt);
  expect((await handler({ ...next, patch: { kind: 'grain', kernel: 3 } }, auth)).error?.code).toBe('idempotency_conflict');
  expect((await handler({ ...next, operationId: crypto.randomUUID() }, auth)).error?.code).toBe('conflict');
  fail = false;
  expect((await handler({ ...guard(), action: 'retry' }, auth)).snapshot?.persistence).toBe('saved');
  const restored = createMarkdownSettings(async () => backend);
  await restored.getState().load();
  expect(restored.getState().value).toMatchObject({ readingEnhancement: { mode: 'grain' }, grainKernel: 5 });
  const mcp = createMcpSession({ run: async () => { throw Error('unused'); } }, { backdrop: { settings: restored, authorize: auth } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'material-test', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain(markdownReadingEnhancementV4.name);
  expect(await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: markdownReadingEnhancementV4.name, arguments: { action: 'get' } } }))
    .toMatchObject({ result: { structuredContent: { version: 4, snapshot: { value: { enhancement: { mode: 'grain' }, grainKernel: 5 } } } } });
  mcp.dispose();
});
