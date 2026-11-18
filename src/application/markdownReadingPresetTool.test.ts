import { expect, it } from 'vitest';
import { appearanceBackdropImageBudget, createMarkdownSettings } from '../editor/markdownSettings';
import { applyReadingPreset, readingPresetHandler, readingPresetTool } from './markdownReadingPresetTool';
import { settingsJsonByteLimit } from '../infrastructure/settings';
import { createMcpSession } from './mcp';

const grant = { principalId: 'synthetic', generation: 'first' };
function fixture() {
  let saved: unknown = null, fail = false;
  const open = async () => ({
    get: async <T>() => structuredClone(saved) as T | null,
    set: async (_: string, value: unknown) => { if (fail) throw Error('fixture storage failure');
      if (new TextEncoder().encode(JSON.stringify(value)).byteLength > settingsJsonByteLimit) throw Error('fixture 1 MB limit');
      saved = structuredClone(value); },
  });
  const settings = createMarkdownSettings(open);
  const guard = () => ({ operationId: crypto.randomUUID(), sessionId: settings.getState().sessionId, expectedVersion: settings.getState().version });
  return { settings, guard, restart: () => createMarkdownSettings(open), fail: (value: boolean) => { fail = value; } };
}

it('round-trips a manual override and the original appearance through storage', async () => {
  const { settings, restart } = fixture();
  await settings.getState().load();
  const original = settings.getState().value;
  await settings.getState().change({ fontSize: 22, width: 990, textColor: '#887766', readingEnhancement: { ...original.readingEnhancement, mode: 'glass' } });
  const prior = settings.getState().value;
  await applyReadingPreset(settings, 'light');
  expect(settings.getState().value).toMatchObject({ backdrop: { kind: 'color', color: '#f6f3ec' }, fontSize: 18, width: 760, readingEnhancement: { mode: 'off' } });
  await applyReadingPreset(settings, 'dark');
  await settings.getState().change({ fontSize: 24, width: 860 });
  const reloaded = restart(); await reloaded.getState().load();
  expect(reloaded.getState().value).toMatchObject({ fontSize: 24, width: 860, readingPreset: { kind: 'dark', restore: { fontSize: 22 } } });
  const reset = await readingPresetHandler(reloaded)({ action: 'reset', operationId: crypto.randomUUID(), sessionId: reloaded.getState().sessionId,
    expectedVersion: reloaded.getState().version }, () => grant);
  expect(reset.snapshot?.value).toEqual({ preset: null, canRestore: false });
  expect(reloaded.getState().value).toEqual(prior);
});

it('enforces permission, fixed versions, cancellation and original receipts after retry', async () => {
  const f = fixture(); await f.settings.getState().load();
  const handler = readingPresetHandler(f.settings);
  const request = { action: 'change', ...f.guard(), patch: { preset: 'dark' } };
  const invoke = (args: unknown, signal?: AbortSignal) => handler(args, () => grant, signal);
  expect((await handler(request, () => null)).error?.code).toBe('permission_denied');
  expect((await invoke(request, AbortSignal.abort())).state).toBe('cancelled');
  f.fail(true);
  const failed = await invoke(request);
  expect(failed).toMatchObject({ state: 'applied', snapshot: { persistence: 'error', value: { preset: 'dark' } }, error: { code: 'storage' } });
  expect((await invoke({ ...request, patch: { preset: 'light' } })).error?.code).toBe('idempotency_conflict');
  expect((await invoke({ ...request, operationId: crypto.randomUUID() })).error?.code).toBe('conflict');
  f.fail(false);
  expect((await invoke({ action: 'retry', ...f.guard() })).snapshot?.persistence).toBe('saved');
  expect(await invoke(request)).toEqual(failed);
  const restarted = f.restart(); await restarted.getState().load();
  expect(restarted.getState().value.readingPreset?.kind).toBe('dark');
});

it('publishes independent MCP discovery and reflects settings changed through the shared UI action', async () => {
  const { settings } = fixture();
  let authorized = false;
  const session = createMcpSession({ run: async () => { throw Error('unexpected document operation'); } },
    { backdrop: { settings, authorize: () => authorized ? grant : null } });
  try {
    await session.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } } });
    await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const descriptor = await session.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(descriptor).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: readingPresetTool.name })]) } });
    const query = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: readingPresetTool.name, arguments: { action: 'get' } } };
    expect(await session.handle(query)).toMatchObject({ result: { structuredContent: { error: { code: 'permission_denied' } } } });
    authorized = true;
    await settings.getState().load(); await applyReadingPreset(settings, 'light');
    expect(await session.handle(query)).toMatchObject({ result: { structuredContent: { snapshot: { value: { preset: 'light', canRestore: true } } } } });
  } finally { session.dispose(); }
});


it('retains a large original image without duplicating it or exceeding the settings limit', async () => {
  const { settings, restart } = fixture();
  await settings.getState().load();
  const backdrop = { ...settings.getState().value.backdrop, kind: 'image' as const, name: 'original.webp', image: `data:image/webp;base64,${'A'.repeat(699_900)}` };
  expect((await settings.getState().change({ backdrop })).saved).toBe(true);
  expect((await applyReadingPreset(settings, 'light')).saved).toBe(true);
  const presetValue = settings.getState().value;
  expect(presetValue.backdrop.image).toBeNull();
  const budget = appearanceBackdropImageBudget(presetValue);
  expect(budget).toBeLessThan(300_000);
  const override = { ...backdrop, name: 'override.webp', image: `data:image/webp;base64,${'B'.repeat(budget - 32)}` };
  expect((await settings.getState().change({ backdrop: override })).saved).toBe(true);
  const reloaded = restart(); await reloaded.getState().load();
  expect(reloaded.getState().value.backdrop).toEqual(override);
  expect(reloaded.getState().value.readingPreset?.restore.backdrop).toEqual(backdrop);
});
