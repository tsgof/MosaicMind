import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { changeReadingPlate, markdownReadingPlateDescriptor, markdownReadingPlateTool, readingPlateHandler } from './markdownReadingPlateTool';
import { createMcpSession } from './mcp';
import type { BackdropGrant } from './markdownBackdropTool';

const grant = { principalId: 'synthetic-reader', generation: crypto.randomUUID() };
it('freezes the new descriptor independently from existing v1 envelopes', () => {
  const descriptor = markdownReadingPlateDescriptor();
  const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  expect({ name: descriptor.name, input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema) }).toMatchInlineSnapshot(`
    {
      "input": "a55eaf88e0e565294d4774fbaa9581f13466f5b0dcb649881dab391f34d603e4",
      "name": "markdown_reading_plate_v1",
      "output": "521e69d555d32aea67bf308d1083baca1629a10377f8f25a4fcc1a4fe6fe1ab3",
    }
  `);
});
const setup = (save: () => Promise<void> = async () => undefined) => {
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set: save }));
  const handler = readingPlateHandler(settings);
  const command = (action = 'change') => ({ action, operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId,
    expectedVersion: settings.getState().version, ...(action === 'change' ? { patch: { tone: 'light', opacity: 85 } } : {}) });
  return { settings, handler, command };
};
it('requires background permission, guards cancellation and UI conflicts, and returns original receipts without replaying', async () => {
  const c = setup();
  expect((await c.handler({ action: 'get' }, () => null)).error?.code).toBe('permission_denied');
  const command = c.command(), controller = new AbortController(); controller.abort();
  expect((await c.handler(command, () => grant, controller.signal)).state).toBe('cancelled');
  const result = await c.handler(command, () => grant);
  expect(result).toMatchObject({ state: 'applied', snapshot: { value: { tone: 'light', opacity: 85 }, persistence: 'saved' } });
  await changeReadingPlate(c.settings, { tone: 'dark', opacity: 60 });
  expect(await c.handler(command, () => grant)).toEqual(result);
  expect(c.settings.getState().value.readingPlate).toEqual({ tone: 'dark', opacity: 60 });
  expect((await c.handler({ ...command, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  expect((await c.handler({ ...command, patch: { opacity: 99 } }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.handler(c.command('reset'), () => grant)).snapshot?.value.tone).toBe('off');
});
it('retains the applied value on storage failure, retries explicitly, and rejects revoked grants and extra authority', async () => {
  let fail = true;
  const c = setup(async () => { if (fail) throw Error('synthetic full disk'); });
  const command = c.command();
  expect((await c.handler(command, () => grant)).error?.code).toBe('storage');
  expect(c.settings.getState().value.readingPlate.tone).toBe('light'); fail = false;
  expect((await c.handler(command, () => grant)).error?.code).toBe('storage');
  expect((await c.handler(c.command('retry'), () => grant)).snapshot?.persistence).toBe('saved');
  let active: BackdropGrant | null = grant;
  const pending = c.handler({ action: 'get' }, () => active); active = null;
  expect((await pending).snapshot).toBeNull();
  for (const patch of [{ opacity: -1 }, { opacity: 101 }, { opacity: 0.5 }, { tone: 'url(x)' }, { image: 'secret' }, {}]) {
    expect(markdownReadingPlateTool.input.safeParse({ ...command, patch }).success).toBe(false);
  }
  for (let i = 0; i < 126; i++) expect((await c.handler(c.command(), () => grant)).state).toBe('applied');
  expect((await c.handler(c.command(), () => grant)).error?.code).toBe('capacity');
});
it('withholds results if authorization changes during persistence and isolates receipts by principal', async () => {
  let finish!: () => void;
  const c = setup(() => new Promise<void>(resolve => { finish = resolve; }));
  let active: BackdropGrant | null = grant;
  const command = c.command(), pending = c.handler(command, () => active);
  await c.settings.getState().load(); await Promise.resolve(); await Promise.resolve();
  active = null; finish();
  expect((await pending).error?.code).toBe('permission_denied');
  expect((await c.handler(command, () => ({ ...grant, principalId: 'other-reader' }))).error?.code).toBe('conflict');
});
it('discovers and applies the separate tool through MCP, with state shared with the trusted UI', async () => {
  const c = setup(); let active: BackdropGrant | null = null;
  const session = createMcpSession({ run: async () => { throw Error('note permission is insufficient'); } }, { backdrop: { settings: c.settings, authorize: () => active } });
  await session.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic-reader', version: '1' } } });
  await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(JSON.stringify(await session.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))).toContain('markdown_reading_plate_v1');
  const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'markdown_reading_plate_v1', arguments: c.command() } };
  expect(JSON.stringify(await session.handle(call))).toContain('permission_denied'); active = grant;
  expect(await session.handle(call)).toMatchObject({ result: { structuredContent: { state: 'applied', snapshot: { value: { tone: 'light', opacity: 85 } } } } });
  expect(c.settings.getState().value.readingPlate).toEqual({ tone: 'light', opacity: 85 });
  session.dispose();
});
