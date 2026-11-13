import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { createMarkdownSettings, appearanceSchema } from '../editor/markdownSettings';
import { changeReadingEnhancement, readingEnhancementHandler, markdownReadingEnhancementDescriptor, markdownReadingEnhancementTool } from './markdownReadingEnhancementTool';
import { changeReadingPlate, readingPlateHandler } from './markdownReadingPlateTool';
import { changeTextHalo, textHaloHandler } from './markdownTextHaloTool';
import { createMcpSession } from './mcp';
import type { BackdropGrant } from './markdownBackdropTool';

const grant = { principalId: 'synthetic-reader', generation: crypto.randomUUID() };
const setup = (set: () => Promise<void> = async () => undefined) => {
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set }));
  const handler = readingEnhancementHandler(settings);
  const command = (patch: unknown = { kind: 'mode', mode: 'blur' }, action = 'change') => ({ action, operationId: crypto.randomUUID(),
    sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version, ...(action === 'change' ? { patch } : {}) });
  return { settings, handler, command };
};
it('maps legacy settings once, keeps every parameter, and stays off after save/restart', async () => {
  const raw = { readingPlate: { tone: 'dark', opacity: 63 }, textHalo: { tone: 'light', radius: 9, opacity: 79 }, backdrop: { kind: 'image', blur: 36, tint: 75 } };
  let stored: unknown = raw;
  const backend = { get: async <T,>() => stored as T, set: async (_key: string, value: unknown) => { stored = structuredClone(value); } };
  const settings = createMarkdownSettings(async () => backend); await settings.getState().load();
  expect(settings.getState().value.readingEnhancement.mode).toBe('plate');
  await changeReadingEnhancement(settings, { kind: 'mode', mode: 'off' });
  const reopened = createMarkdownSettings(async () => backend); await reopened.getState().load();
  expect(reopened.getState().value).toMatchObject({ readingEnhancement: { mode: 'off' }, ...raw });
  expect(appearanceSchema.parse({ textHalo: raw.textHalo }).readingEnhancement.mode).toBe('halo');
  expect(appearanceSchema.parse({ backdrop: raw.backdrop }).readingEnhancement.mode).toBe('blur');
  expect(appearanceSchema.parse({}).readingEnhancement.mode).toBe('off');
});
it('separates parameters from mode, and legacy enable/disable obeys the same mutual exclusion', async () => {
  const { settings } = setup(); await settings.getState().load();
  await changeReadingEnhancement(settings, { kind: 'halo', values: { tone: 'dark', opacity: 0 } });
  expect(settings.getState().value.readingEnhancement.mode).toBe('off');
  await changeReadingEnhancement(settings, { kind: 'mode', mode: 'blur' });
  await changeReadingPlate(settings, { opacity: 20 });
  expect(settings.getState().value.readingEnhancement.mode).toBe('blur');
  await changeReadingPlate(settings, { tone: 'light' });
  expect(settings.getState().value.readingEnhancement.mode).toBe('plate');
  await changeTextHalo(settings, { tone: 'dark' });
  expect(settings.getState().value.readingEnhancement.mode).toBe('halo');
  expect((await readingPlateHandler(settings)({ action: 'get' }, () => grant)).snapshot?.value.tone).toBe('off');
  expect(settings.getState().value.readingPlate.tone).toBe('light');
  await changeReadingPlate(settings, { tone: 'off' });
  expect(settings.getState().value.readingEnhancement.mode).toBe('halo');
  await changeTextHalo(settings, { tone: 'off' });
  expect(settings.getState().value.readingEnhancement.mode).toBe('off');
  expect((await textHaloHandler(settings)({ action: 'get' }, () => grant)).snapshot?.value.tone).toBe('off');
  expect(settings.getState().value.readingPlate.opacity).toBe(20);
});
it('guards permission, cancellation, CAS, idempotency, storage failure and explicit retry', async () => {
  let fail = true;
  const c = setup(async () => { if (fail) throw Error('synthetic disk full'); });
  expect((await c.handler({ action: 'get' }, () => null)).error?.code).toBe('permission_denied');
  const controller = new AbortController(); controller.abort(); const command = c.command();
  expect((await c.handler(command, () => grant, controller.signal)).state).toBe('cancelled');
  const applied = await c.handler(command, () => grant);
  expect(applied).toMatchObject({ version: 2, state: 'applied', error: { code: 'storage' }, snapshot: { value: { enhancement: { mode: 'blur' } } } });
  fail = false;
  expect(await c.handler(command, () => grant)).toEqual(applied);
  expect((await c.handler({ ...command, patch: { kind: 'mode', mode: 'off' } }, () => grant)).error?.code).toBe('idempotency_conflict');
  expect((await c.handler({ ...command, operationId: crypto.randomUUID() }, () => grant)).error?.code).toBe('conflict');
  expect((await c.handler(c.command(undefined, 'retry'), () => grant)).snapshot?.persistence).toBe('saved');
  for (const patch of [{ kind: 'mode', mode: 'all' }, { kind: 'blur', values: { strength: 33 } }, { kind: 'blur', values: { spread: -1 } }, { kind: 'plate', values: {} }, { kind: 'halo', values: { image: 'secret' } }]) {
    expect(markdownReadingEnhancementTool.input.safeParse(c.command(patch)).success).toBe(false);
  }
});
it('withholds data after grant changes during storage and preserves the original receipt', async () => {
  let finish!: () => void; let active: BackdropGrant | null = grant;
  const c = setup(() => new Promise<void>(resolve => { finish = resolve; }));
  const command = c.command(), pending = c.handler(command, () => active);
  await c.settings.getState().load(); await Promise.resolve(); await Promise.resolve();
  active = null; finish(); expect((await pending).error?.code).toBe('permission_denied');
  active = grant; expect((await c.handler(command, () => active)).state).toBe('applied');
});
it('reports an already started save honestly when cancellation arrives during persistence', async () => {
  let finish!: () => void, began!: () => void;
  const started = new Promise<void>(resolve => { began = resolve; });
  const c = setup(() => new Promise<void>(resolve => { finish = resolve; began(); }));
  const controller = new AbortController(), command = c.command();
  const pending = c.handler(command, () => grant, controller.signal);
  await started; controller.abort(); finish();
  const result = await pending;
  expect(result).toMatchObject({ state: 'applied', snapshot: { persistence: 'saved', value: { enhancement: { mode: 'blur' } } } });
  expect(await c.handler(command, () => grant)).toEqual(result);
});
it('discovers the independent v2 tool and shares UI/MCP rules without extending v1', async () => {
  const c = setup();
  const mcp = createMcpSession({ run: async () => { throw Error('no notes'); } }, { backdrop: { settings: c.settings, authorize: () => grant } });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic', version: '1' } } });
  await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const get = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'markdown_reading_enhancement_v2', arguments: { action: 'get' } } });
  expect(get).toMatchObject({ result: { structuredContent: { version: 2, state: 'ok' } } });
  await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'markdown_reading_enhancement_v2', arguments: c.command() } });
  expect(c.settings.getState().value.readingEnhancement.mode).toBe('blur'); mcp.dispose();
  const descriptor = markdownReadingEnhancementDescriptor();
  const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
  expect({ name: descriptor.name, input: digest(descriptor.inputSchema), output: digest(descriptor.outputSchema) }).toMatchSnapshot();
});
