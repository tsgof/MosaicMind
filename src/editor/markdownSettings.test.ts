import { describe, expect, it, vi } from 'vitest';
import { appearanceSchema, createMarkdownSettings, defaultAppearance, indentString, markdownSettingsKey } from './markdownSettings';

describe('typed SQLite appearance settings', () => {
  it('keeps legacy text halos disabled and bounds corrupt halo values', () => {
    expect(appearanceSchema.parse({ fontSize: 18 }).textHalo).toEqual({ tone: 'off', radius: 6, opacity: 75 });
    expect(appearanceSchema.parse({ textHalo: { tone: 'url(x)', radius: 99, opacity: -1 } }).textHalo).toEqual({ tone: 'off', radius: 6, opacity: 75 });
    expect(appearanceSchema.parse({ textHalo: null }).textHalo).toEqual({ tone: 'off', radius: 6, opacity: 75 });
  });
  it('keeps older reading settings disabled and bounds malformed plate settings', () => {
    expect(appearanceSchema.parse({ fontSize: 18 }).readingPlate).toEqual({ tone: 'off', opacity: 80 });
    expect(appearanceSchema.parse({ readingPlate: { tone: 'url(x)', opacity: -1 } }).readingPlate).toEqual({ tone: 'off', opacity: 80 });
    expect(appearanceSchema.parse({ readingPlate: null }).readingPlate).toEqual({ tone: 'off', opacity: 80 });
  });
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
  it('rejects remote/path/SVG backgrounds and bounds every effect while loading older settings', () => {
    for (const image of ['https://example.com/a.png', 'file:///secret.png', 'data:image/svg+xml;base64,AAAA', 'url(javascript:evil)']) {
      const parsed = appearanceSchema.parse({ backdrop: { image, kind: 'image', blur: 999, tint: -1, saturation: 201, brightness: 0, position: 'url(evil)' }, recentColors: ['var(--evil)'] });
      expect(parsed.backdrop).toMatchObject({ image: null, blur: 16, tint: 70, saturation: 100, brightness: 100, position: 'center' });
      expect(parsed.recentColors).toEqual([]);
    }
    expect(appearanceSchema.parse({ fontSize: 18 }).backdrop.kind).toBe('none');
  });
  it('defaults old settings to hidden line and heading numbers and persists changes', async () => {
    let stored: unknown = { fontSize: 18 };
    const backend = { get: async <T,>() => stored as T, set: async (_key: string, value: unknown) => { stored = structuredClone(value); } };
    const settings = createMarkdownSettings(async () => backend);
    await settings.getState().load();
    expect(settings.getState().value).toMatchObject({ fontSize: 18, codeLineNumbers: false, previewHeadingNumbers: false });
    await settings.getState().change({ codeLineNumbers: true, previewHeadingNumbers: true });
    const reopened = createMarkdownSettings(async () => backend);
    await reopened.getState().load();
    expect(reopened.getState().value).toMatchObject({ codeLineNumbers: true, previewHeadingNumbers: true });
    expect(appearanceSchema.parse({ previewHeadingNumbers: 1 }).previewHeadingNumbers).toBe(false);
    expect(appearanceSchema.parse({ codeLineNumbers: 'yes' }).codeLineNumbers).toBe(false);
  });
  it('defaults old or invalid rail preferences to branches and restores classic on reload', async () => {
    let stored: unknown = { fontSize: 18, quickNavigation: false };
    const backend = { get: async <T,>() => stored as T, set: async (_key: string, value: unknown) => { stored = structuredClone(value); } };
    const settings = createMarkdownSettings(async () => backend);
    await settings.getState().load();
    expect(settings.getState().value).toMatchObject({ quickNavigationStyle: 'branch', quickNavigation: false });
    expect(appearanceSchema.parse({ quickNavigationStyle: 'unknown' }).quickNavigationStyle).toBe('branch');
    await settings.getState().change({ quickNavigationStyle: 'classic' });
    const reopened = createMarkdownSettings(async () => backend);
    await reopened.getState().load();
    expect(reopened.getState().value).toMatchObject({ quickNavigationStyle: 'classic', quickNavigation: false, fontSize: 18 });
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
    expect(first.getState().value.focusWritingLine).toBe(false);
    expect(appearanceSchema.parse({ focusWritingLine: 'yes' }).focusWritingLine).toBe(false);
    const writes = [first.getState().change({ font: 'serif', focusWritingLine: true }), first.getState().change({ fontSize: 19, split: 62, width: 920, wrap: false, sync: false })];
    await first.getState().flush(); await Promise.all(writes);
    const second = createMarkdownSettings(async () => backend); await second.getState().load();
    expect(second.getState().value).toEqual(first.getState().value); expect(second.getState().status).toBe('saved');
    expect(second.getState().value).toMatchObject({ focusWritingLine: true, typewriter: false });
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
