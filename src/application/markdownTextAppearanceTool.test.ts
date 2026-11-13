import { expect, it } from 'vitest';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { markdownTextAppearanceTool, textAppearanceHandler } from './markdownTextAppearanceTool';
import { createMcpSession } from './mcp';
import type { BackdropGrant } from './markdownBackdropTool';

const grant = { principalId: 'synthetic-user', generation: crypto.randomUUID() };
const setup = (save = async () => undefined) => {
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: save }));
  const handler = textAppearanceHandler(settings);
  const command = (action = 'change', color = '#bd1234') => ({ action, operationId: crypto.randomUUID(),
    sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version, ...(action === 'change' ? { color } : {}) });
  return { settings, handler, command };
};
it('requires separate permission, checks versions, cancellation and returns stable receipts without overwriting newer UI colors', async () => {
  const c = setup();
  expect((await c.handler({ action: 'get' }, () => null)).error?.code).toBe('permission_denied');
  const command = c.command();
  const cancel = new AbortController(); cancel.abort();
  expect((await c.handler(command, () => grant, cancel.signal)).state).toBe('cancelled');
  const result = await c.handler(command, () => grant);
  expect(result).toMatchObject({ state: 'applied', snapshot: { color: '#bd1234', persistence: 'saved' } });
  await c.settings.getState().change({ textColor: '#123abc' });
  expect(await c.handler(command, () => grant)).toEqual(result);
  expect(c.settings.getState().value.textColor).toBe('#123abc');
  expect((await c.handler({ ...command, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  expect((await c.handler({ ...command, color: '#123abc' }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.handler(c.command('reset'), () => grant)).snapshot?.color).toBeNull();
});
it('retains failed settings and retries explicitly while guarding authorization changes and operation capacity', async () => {
  let fail = true;
  const c = setup(async () => { if (fail) throw Error('synthetic disk failure'); });
  const command = c.command();
  expect((await c.handler(command, () => grant)).error?.code).toBe('storage');
  fail = false;
  expect((await c.handler(command, () => grant)).error?.code).toBe('storage');
  expect((await c.handler(c.command('retry'), () => grant)).snapshot?.persistence).toBe('saved');
  let active: BackdropGrant | null = grant;
  const pending = c.handler({ action: 'get' }, () => active); active = null;
  expect((await pending).snapshot).toBeNull();
  for (let i = 0; i < 126; i++) expect((await c.handler(c.command(), () => grant)).state).toBe('applied');
  expect((await c.handler(c.command(), () => grant)).error?.code).toBe('capacity');
  for (const color of ['#fff', 'red', 'url(x)', '#12345678']) expect(markdownTextAppearanceTool.input.safeParse({ ...command, color }).success).toBe(false);
});
it('discovers and calls the independent versioned tool through MCP with explicit authorization and visible UI state', async () => {
  const c = setup(); let active: BackdropGrant | null = null;
  const session = createMcpSession({ run: async () => { throw Error('note authorization is insufficient'); } }, { textAppearance: { settings: c.settings, authorize: () => active } });
  await session.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic-text', version: '1' } } });
  await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await session.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain('markdown_text_appearance_v1');
  const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'markdown_text_appearance_v1', arguments: c.command() } };
  expect(JSON.stringify(await session.handle(call))).toContain('permission_denied'); active = grant;
  expect(await session.handle(call)).toMatchObject({ result: { structuredContent: { state: 'applied', snapshot: { color: '#bd1234' } } } });
  expect(c.settings.getState().value.textColor).toBe('#bd1234');
  session.dispose();
});
