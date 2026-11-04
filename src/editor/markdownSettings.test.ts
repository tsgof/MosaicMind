import { describe, expect, it, vi } from 'vitest';
import { appearanceSchema, createMarkdownSettings, defaultAppearance, indentString, markdownSettingsKey } from './markdownSettings';

describe('typed SQLite appearance settings', () => {
  it('uses bounded fallback values for corrupt or hostile fields', () => {
    expect(appearanceSchema.parse({ font: 'url(https://evil)', fontSize: 999, wrap: 'yes', width: -1, split: 101, sync: null })).toEqual(defaultAppearance);
  });
  it('locks Tab defaults to edit semantics, demoted lists and two-space indentation', () => {
    expect(defaultAppearance).toMatchObject({ tabMovesFocus: false, tabOnList: 'demote', indentSize: 2, indentSpaces: true });
    expect(indentString(defaultAppearance)).toBe('  ');
    const parsed = appearanceSchema.parse({ tabOnList: 'weird', tabAcceptsSuggestion: 'explicit', indentSize: 99, indentSpaces: 'yes', tabMovesFocus: 1 });
    expect(parsed).toMatchObject({ tabOnList: 'demote', indentSize: 2, indentSpaces: true, tabMovesFocus: false });
    expect(parsed).not.toHaveProperty('tabAcceptsSuggestion');
  });
  it('does not allow asynchronous loading to overwrite an already applied setting', async () => {
    let resolve!: (value: null) => void;
    const set = vi.fn().mockResolvedValue(undefined);
    const settings = createMarkdownSettings(async () => ({ get: () => new Promise<null>(done => { resolve = done; }), set }));
    const loading = settings.getState().load(); await Promise.resolve(); await Promise.resolve();
    await settings.getState().change({ fontSize: 20 }); resolve(null); await loading;
    expect(settings.getState().value.fontSize).toBe(20); expect(set).toHaveBeenCalledWith(markdownSettingsKey, { ...defaultAppearance, fontSize: 20 });
  });
  it('serializes writes, flushes, and really loads the last values into a new settings session', async () => {
    let stored: unknown;
    const backend = { get: async <T,>() => (stored ?? null) as T | null, set: vi.fn(async (_key, value) => { stored = structuredClone(value); }) };
    const first = createMarkdownSettings(async () => backend); await first.getState().load();
    const writes = [first.getState().change({ font: 'serif' }), first.getState().change({ fontSize: 19, split: 62, width: 920, wrap: false, sync: false })];
    await first.getState().flush(); await Promise.all(writes);
    const second = createMarkdownSettings(async () => backend); await second.getState().load();
    expect(second.getState().value).toEqual(first.getState().value); expect(second.getState().status).toBe('saved');
    expect(backend.set).toHaveBeenCalledTimes(2);
  });
  it('reports failed persistence, keeps local appearance and retries explicitly', async () => {
    const set = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    const settings = createMarkdownSettings(async () => ({ get: async () => null, set }));
    await settings.getState().load(); await settings.getState().change({ fontSize: 22 });
    expect(settings.getState()).toMatchObject({ value: { fontSize: 22 }, status: 'error' });
    expect(settings.getState().error).toContain('disk full'); await settings.getState().retry(); expect(settings.getState().status).toBe('saved');
  });
  it('falls back safely when JSON storage cannot be read', async () => {
    const settings = createMarkdownSettings(async () => ({ get: async () => { throw new Error('bad JSON'); }, set: async () => undefined }));
    await settings.getState().load(); expect(settings.getState().value).toEqual(defaultAppearance); expect(settings.getState().error).toContain('bad JSON');
  });
});
