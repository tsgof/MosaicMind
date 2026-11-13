import { expect, it } from 'vitest';
import { backdropHandler, markdownBackdropDescriptor, markdownBackdropTool, type BackdropGrant } from './markdownBackdropTool';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { createMcpSession } from './mcp';

const grant = { principalId: crypto.randomUUID(), generation: crypto.randomUUID() };
function setup(fail = false) {
  let failing = fail;
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => { if (failing) throw Error('disk full'); } }));
  return { settings, handler: backdropHandler(settings), recover: () => { failing = false; },
    change: () => ({ action: 'change' as const, operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version, patch: { kind: 'color', blur: 32, tint: 65 } }) };
}
it('requires independent permission and guards concurrent UI edits, idempotency, cancellation and image access', async () => {
  const c = setup();
  expect((await c.handler({ action: 'get' }, () => null)).error?.code).toBe('permission_denied');
  await c.handler({ action: 'get' }, () => grant);
  const args = c.change(), first = await c.handler(args, () => grant);
  expect(first.state).toBe('applied');
  expect(first.snapshot?.value).toMatchObject({ kind: 'color', blur: 32, tint: 65 });
  expect(c.settings.getState().value.backdrop.blur).toBe(32);
  expect(await c.handler(args, () => grant)).toEqual(first);
  expect((await c.handler({ ...args, patch: { blur: 10 } }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.handler({ ...args, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  const controller = new AbortController(); controller.abort();
  expect((await c.handler(c.change(), () => grant, controller.signal)).state).toBe('cancelled');
  expect((await c.handler({ ...c.change(), patch: { kind: 'image' } }, () => grant)).error?.code).toBe('image_required');
  for (const patch of [{ image: 'data:image/png;base64,AAAA' }, { blur: 65 }, { tint: -1 }, { color: 'url(file:///x)' }, { fit: 'anything' }]) {
    expect(markdownBackdropTool.input.safeParse({ ...c.change(), patch }).success).toBe(false);
  }
  expect(() => markdownBackdropDescriptor()).not.toThrow();
});
it('preserves the applied background after storage failure and retries without replaying the original operation', async () => {
  const c = setup(true); await c.settings.getState().load();
  const args = c.change(), first = await c.handler(args, () => grant);
  expect(first.error?.code).toBe('storage'); expect(first.snapshot?.persistence).toBe('error');
  expect(c.settings.getState().value.backdrop.blur).toBe(32);
  c.recover(); expect(await c.handler(args, () => grant)).toEqual(first);
  const result = await c.handler({ action: 'retry', operationId: crypto.randomUUID(), sessionId: c.settings.getState().sessionId, expectedVersion: c.settings.getState().version }, () => grant);
  expect(result.snapshot?.persistence).toBe('saved');
});
it('retains the original save receipt across revocation and only discloses it after renewed independent authorization', async () => {
  let release!: () => void;
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => new Promise<void>(resolve => { release = resolve; }) }));
  await settings.getState().load();
  let active: BackdropGrant | null = grant;
  const handler = backdropHandler(settings), args = { action: 'change', operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId, expectedVersion: 0, patch: { blur: 31 } };
  const pending = handler(args, () => active);
  for (let tick = 0; tick < 8 && !release; tick++) await Promise.resolve();
  expect(settings.getState().value.backdrop.blur).toBe(31);
  active = null; release();
  expect((await pending).snapshot).toBeNull();
  active = { ...grant, generation: crypto.randomUUID() };
  expect(await handler(args, () => active)).toMatchObject({ state: 'applied', snapshot: { version: 1, persistence: 'saved', value: { blur: 31 } } });
  expect(settings.getState().version).toBe(1);
});
it('revokes access before loading or disclosure completes and bounds operation identities', async () => {
  const c = setup(); let active: BackdropGrant | null = grant;
  const request = c.handler({ action: 'get' }, () => active); active = null;
  expect((await request).snapshot).toBeNull();
  for (let index = 0; index < 128; index++) expect((await c.handler(c.change(), () => grant)).state).toBe('applied');
  expect((await c.handler(c.change(), () => grant)).error?.code).toBe('capacity');
});
it('discovers the independent tool over MCP, denies default access and returns a redacted verifiable snapshot', async () => {
  const c = setup(); let active: BackdropGrant | null = null;
  const session = createMcpSession({ run: async () => { throw Error('must not use note authority'); } }, { backdrop: { settings: c.settings, authorize: () => active } });
  await session.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'backdrop', version: '1' } } });
  await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const discovery = JSON.stringify(await session.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
  expect(discovery).toContain('markdown_backdrop_v1');
  const query = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'markdown_backdrop_v1', arguments: { action: 'get' } } };
  expect(JSON.stringify(await session.handle(query))).toContain('permission_denied'); active = grant;
  const response = await session.handle(query);
  expect(response).toMatchObject({ result: { structuredContent: { state: 'ok', snapshot: { value: { hasImage: false, kind: 'none' } } } } });
  expect(JSON.stringify(response)).not.toContain('"name":'); expect(JSON.stringify(response)).not.toContain('"image":');
  session.dispose();
});
