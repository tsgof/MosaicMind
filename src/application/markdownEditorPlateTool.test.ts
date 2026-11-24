import { editorPlateCss } from '../editor/cherry/editorPlateCss';
import { describe, expect, it } from 'vitest';
import { editorPlatePresets, editorPlateRatio, resolveEditorPlate } from '../editor/markdownEditorPlate';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { changeEditorPlate, editorPlateHandler, readEditorPlate } from './markdownEditorPlateTool';
import { applyReadingPreset } from './markdownReadingPresetTool';

const grant = () => ({ principalId: 'fixture', generation: 'grant' });
describe('editor plate settings', () => {
  it('preserves legacy solid on load and separates subsequent image/reading settings', async () => {
    let persisted: unknown = { backdrop: { kind: 'color', color: '#dce7e3' } };
    const open = async () => ({ get: async <T,>() => persisted as T, set: async (_key: string, value: unknown) => { persisted = value; } });
    const settings = createMarkdownSettings(open);
    await settings.getState().load();
    expect(readEditorPlate(settings)).toEqual({ mode: 'custom', color: '#dce7e3' });
    await changeEditorPlate(settings, { mode: 'preset', preset: 'abyss' });
    const restarted = createMarkdownSettings(open);
    await restarted.getState().load();
    expect(restarted.getState().value.backdrop.kind).toBe('none');
    expect(readEditorPlate(restarted)).toEqual({ mode: 'preset', preset: 'abyss' });
    await applyReadingPreset(restarted, 'light');
    await changeEditorPlate(restarted, { mode: 'preset', preset: 'violet' });
    expect(restarted.getState().value).toMatchObject({ readingPreset: null, backdrop: { kind: 'none' }, editorPlate: { mode: 'preset', preset: 'violet' } });
  });
  it('keeps v1 reset atomic with exiting the current reading preset', async () => {
    const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => {} }));
    await settings.getState().load();
    const base = settings.getState().value;
    const restore = { backdrop: { ...base.backdrop, kind: 'image' as const, name: 'fixture.png', image: 'data:image/png;base64,AA==' },
      textColor: '#235689', fontSize: 23, width: 920, readingEnhancement: { ...base.readingEnhancement, mode: 'halo' as const } };
    await settings.getState().change({ ...restore, editorPlate: { mode: 'preset', preset: 'abyss' } });
    await applyReadingPreset(settings, 'light');
    const { sessionId, version: expectedVersion } = settings.getState();
    const result = await editorPlateHandler(settings)({ action: 'reset', operationId: crypto.randomUUID(), sessionId, expectedVersion }, grant);
    expect(result).toMatchObject({ error: null, snapshot: { value: { mode: 'auto' } } });
    expect(settings.getState().value).toMatchObject({ ...restore, editorPlate: { mode: 'auto' }, readingPreset: null });
  });
  it('requires its independent grant, defends CAS and returns the original operation receipt', async () => {
    const settings = createMarkdownSettings(async () => ({ get: async () => null, set: async () => {} }));
    await settings.getState().load();
    const state = settings.getState(), run = editorPlateHandler(settings);
    const input = { action: 'change', expectedVersion: state.version, sessionId: state.sessionId, operationId: crypto.randomUUID(), patch: { mode: 'custom', color: '#284175' } };
    expect((await run(input, () => null)).error).toBeTruthy();
    const saved = await run(input, grant);
    expect(saved).toMatchObject({ error: null, snapshot: { value: input.patch } });
    expect(await run(input, grant)).toEqual(saved);
    expect((await run({ ...input, operationId: crypto.randomUUID() }, grant)).error).toBeTruthy();
    expect((await run({ ...input, operationId: crypto.randomUUID() }, grant, AbortSignal.abort())).error).toBeTruthy();
  });
  it('guards plain-surface body and link contrast for all presets and representative custom colors', () => {
    const choices = Object.keys(editorPlatePresets) as (keyof typeof editorPlatePresets)[];
    const values = [...choices.map(preset => resolveEditorPlate({ mode: 'preset', preset })), ...['#777777', '#080810', '#fe69ab'].map(color => resolveEditorPlate({ mode: 'custom', color }))];
    for (const colors of values) for (const foreground of [colors!.text, colors!.accent]) expect(editorPlateRatio(foreground, colors!.background)).toBeGreaterThanOrEqual(4.5);
  });
});


it('only supplies paper-specific paint; auto leaves the theme in charge', () => {
  const value = createMarkdownSettings(async () => ({ get: async () => null, set: async () => undefined })).getState().value;
  expect(editorPlateCss(value)).toEqual({});
  const style = editorPlateCss({ ...value, editorPlate: { mode: 'preset', preset: 'abyss' }, textColor: '#112233' });
  expect(Object.keys(style).sort()).toEqual(['--editor-plate-accent', '--editor-plate-bg', '--editor-plate-muted', '--editor-plate-override', '--editor-plate-text']);
  expect(style['--editor-plate-bg']).toBe('#1e222a');
  expect(style['--editor-plate-override']).toBe('#112233');
  expect(editorPlateRatio(style['--editor-plate-muted']!, style['--editor-plate-bg']!)).toBeGreaterThanOrEqual(4.5);
});
