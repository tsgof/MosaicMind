import { expect, it } from 'vitest';
import { appearanceSchema, createMarkdownSettings } from '../editor/markdownSettings';
import { defaultCodeAppearance } from '../editor/markdownCodeAppearance';
import { codeAppearanceHandler, markdownCodeAppearanceTool } from './markdownCodeAppearanceTool';
import { createMcpSession } from './mcp';

it('requires independent permission and shares saved, versioned appearance with the UI', async () => {
  let stored: unknown = { fontSize: 18 }, fail = false;
  const backend = async () => ({ get: async <T,>() => stored as T, set: async (_: string, value: unknown) => {
    if (fail) throw Error('fixture storage failure'); stored = structuredClone(value);
  } });
  const settings = createMarkdownSettings(backend), grant = { principalId: 'fixture', generation: '1' };
  let active: typeof grant | null = null;
  const authorize = () => active;
  const mcp = createMcpSession({ run: async () => { throw Error('no document access'); } },
    { backdrop: { authorize: () => grant, settings }, codeAppearance: { authorize, settings } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'code', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const name = markdownCodeAppearanceTool.name;
  expect(JSON.stringify(await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain(name);
  const call = (args: unknown) => mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } });
  expect(await call({ action: 'get' })).toMatchObject({ result: { structuredContent: { error: { code: 'permission_denied' }, snapshot: null } } });
  active = grant;
  expect(await call({ action: 'get' })).toMatchObject({ result: { structuredContent: { snapshot: { value: defaultCodeAppearance } } } });
  const guard = () => ({ operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version });
  const change = { ...guard(), action: 'change', patch: { theme: 'one-dark', wrap: true } };
  const handler = codeAppearanceHandler(settings);
  const abort = new AbortController(); abort.abort();
  expect((await handler(change, authorize, abort.signal)).state).toBe('cancelled');
  expect(await call({ ...change, patch: {} })).toMatchObject({ error: { code: -32602 } });
  expect(await call({ ...change, patch: { theme: 'bogus' } })).toMatchObject({ error: { code: -32602 } });
  fail = true;
  const receipt = await call(change);
  expect(receipt).toMatchObject({ result: { structuredContent: { state: 'applied', error: { code: 'storage' } } } });
  expect(settings.getState().value).toMatchObject({ codeAppearance: change.patch, fontSize: 18 });
  expect(await call(change)).toEqual(receipt);
  expect((await handler({ ...change, patch: { wrap: false } }, authorize)).error?.code).toBe('idempotency_conflict');
  expect((await handler({ ...change, operationId: crypto.randomUUID() }, authorize)).error?.code).toBe('conflict');
  active = null;
  expect((await handler(change, authorize)).snapshot).toBeNull();
  active = grant; fail = false;
  expect((await handler({ action: 'retry', ...guard() }, authorize)).snapshot?.persistence).toBe('saved');
  const reopened = createMarkdownSettings(backend); await reopened.getState().load();
  expect(reopened.getState().value.codeAppearance).toEqual(change.patch);
  expect((await handler({ action: 'reset', ...guard() }, authorize)).snapshot?.value).toEqual(defaultCodeAppearance);
  expect(appearanceSchema.parse({ codeAppearance: { theme: 'invalid' } }).codeAppearance).toEqual(defaultCodeAppearance);
  mcp.dispose();
});
