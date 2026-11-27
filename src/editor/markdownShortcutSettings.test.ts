// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { appearanceSchema, createMarkdownSettings } from './markdownSettings';
import { defaultWritingShortcuts, effectiveSearchShortcut, writingShortcutFromEvent, writingShortcutOwner, writingShortcutUsesMeta } from './markdownShortcutSettings';

describe('Markdown writing shortcut settings', () => {
  it('defaults legacy and duplicate mappings and rejects shortcuts outside the editor pool', () => {
    expect(appearanceSchema.parse({}).writingShortcuts).toEqual(defaultWritingShortcuts);
    expect(appearanceSchema.parse({ writingShortcuts: { bold: 'Mod-Shift-7', italic: 'Mod-Shift-7' } }).writingShortcuts).toEqual(defaultWritingShortcuts);
    expect(appearanceSchema.parse({ writingShortcuts: { italic: 'Mod-s', bold: null, strike: 'Mod-Shift-9' } }).writingShortcuts)
      .toEqual({ ...defaultWritingShortcuts, bold: null, italic: 'Mod-i', strike: 'Mod-Shift-9' });
    expect(appearanceSchema.parse({}).writingShortcutsEnabled).toBe(true);
  });
  it('preserves a disabled command and a rebound command across settings sessions', async () => {
    let stored: unknown = null;
    const open = async () => ({ get: async <T,>() => stored as T, set: async (_key: string, value: unknown) => { stored = structuredClone(value); } });
    const settings = createMarkdownSettings(open);
    await settings.getState().load();
    const map = { ...defaultWritingShortcuts, bold: 'Mod-Shift-8', italic: null, strike: 'Mod-i', math: 'Mod-Shift-2', linkTemplate: 'Mod-Shift-y', insertResources: 'Mod-Shift-7' } as const;
    await settings.getState().change({ writingShortcuts: map, writingShortcutsEnabled: false });
    const reopened = createMarkdownSettings(open);
    await reopened.getState().load();
    expect(reopened.getState().value.writingShortcuts).toEqual(map);
    expect(reopened.getState().value.writingShortcutsEnabled).toBe(false);
    expect(writingShortcutOwner(map, 'Mod-i')).toBe('strike');
    expect(writingShortcutOwner(map, 'Mod-b')).toBeUndefined();
    expect(writingShortcutOwner(map, 'Mod-Shift-y')).toBe('linkTemplate');
    expect(writingShortcutOwner(map, 'Mod-Shift-7')).toBe('insertResources');
  });
  it('reserves search defaults even when rebound, and restores them only when custom bindings are off', () => {
    const parse = (writingShortcuts: unknown) => appearanceSchema.parse({ writingShortcuts }).writingShortcuts;
    const rebound = parse({ find: 'Mod-Shift-1', replace: null, size12: 'Mod-Shift-2' });
    expect(effectiveSearchShortcut(rebound, true, 'find')).toBe('Mod-Shift-1');
    expect(effectiveSearchShortcut(rebound, true, 'replace')).toBeNull();
    expect(effectiveSearchShortcut(rebound, false, 'find')).toBe('Mod-f');
    expect(effectiveSearchShortcut(rebound, false, 'replace')).toBe('Mod-h');
    expect(parse({ find: 'Mod-Shift-1', size12: 'Mod-f' })).toEqual(defaultWritingShortcuts);
    expect(parse({ replace: 'Mod-Shift-2', size12: 'Mod-Shift-2' })).toEqual(defaultWritingShortcuts);
  });
  it('does not record plain keys, AltGr, IME or app-level shortcuts', () => {
    const mod = writingShortcutUsesMeta() ? { metaKey: true } : { ctrlKey: true };
    const event = (options: KeyboardEventInit) => new KeyboardEvent('keydown', options);
    expect(writingShortcutFromEvent(event({ ...mod, key: 'B' }))).toBe('Mod-b');
    expect(writingShortcutFromEvent(event({ ...mod, shiftKey: true, key: '!', keyCode: 49 }))).toBe('Mod-Shift-1');
    expect(writingShortcutFromEvent(event({ ...mod, shiftKey: true, key: 'Y' }))).toBe('Mod-Shift-y');
    for (const options of [{ key: 'b' }, { ...mod, key: 's' }, { ...mod, altKey: true, key: 'b' },
      { ...mod, isComposing: true, key: 'b' }, { ...mod, shiftKey: true, key: 'P' }, { ...mod, key: 'y' },
      { ...mod, shiftKey: true, key: 'Y', isComposing: true }, { ...mod, shiftKey: true, key: 'Y', modifierAltGraph: true }])
      expect(writingShortcutFromEvent(event(options))).toBeNull();
  });
  it('records only the four Alt digits without capturing other modifiers or composition', () => {
    const platform = vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Win32');
    const chord = (key: string, extra: KeyboardEventInit = {}) =>
      writingShortcutFromEvent(new KeyboardEvent('keydown', { key, altKey: true, ...extra }));
    try {
      for (const digit of ['1', '2', '3', '4']) expect(chord(digit)).toBe(`Alt-${digit}`);
      for (const extra of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }, { modifierAltGraph: true }])
        expect(chord('1', extra)).toBeNull();
      expect(chord('5')).toBeNull();
      expect(appearanceSchema.parse({ writingShortcuts: { size12: 'Alt-1', size18: 'Alt-1' } }).writingShortcuts).toEqual(defaultWritingShortcuts);
      platform.mockReturnValue('MacIntel');
      expect(chord('1')).toBeNull();
    } finally { platform.mockRestore(); }
  });
});
