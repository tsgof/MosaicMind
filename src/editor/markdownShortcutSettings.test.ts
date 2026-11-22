// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { appearanceSchema, createMarkdownSettings } from './markdownSettings';
import { defaultWritingShortcuts, writingShortcutFromEvent, writingShortcutOwner, writingShortcutUsesMeta } from './markdownShortcutSettings';

describe('Markdown writing shortcut settings', () => {
  it('defaults legacy and duplicate mappings and rejects shortcuts outside the editor pool', () => {
    expect(appearanceSchema.parse({}).writingShortcuts).toEqual(defaultWritingShortcuts);
    expect(appearanceSchema.parse({ writingShortcuts: { bold: 'Mod-Shift-7', italic: 'Mod-Shift-7' } }).writingShortcuts).toEqual(defaultWritingShortcuts);
    expect(appearanceSchema.parse({ writingShortcuts: { italic: 'Mod-s', bold: null, strike: 'Mod-Shift-9' } }).writingShortcuts)
      .toEqual({ bold: null, italic: 'Mod-i', strike: 'Mod-Shift-9' });
  });
  it('preserves a disabled command and a rebound command across settings sessions', async () => {
    let stored: unknown = null;
    const open = async () => ({ get: async <T,>() => stored as T, set: async (_key: string, value: unknown) => { stored = structuredClone(value); } });
    const settings = createMarkdownSettings(open);
    await settings.getState().load();
    const map = { bold: 'Mod-Shift-8', italic: null, strike: 'Mod-i' } as const;
    await settings.getState().change({ writingShortcuts: map });
    const reopened = createMarkdownSettings(open);
    await reopened.getState().load();
    expect(reopened.getState().value.writingShortcuts).toEqual(map);
    expect(writingShortcutOwner(map, 'Mod-i')).toBe('strike');
    expect(writingShortcutOwner(map, 'Mod-b')).toBeUndefined();
  });
  it('does not record plain keys, AltGr, IME or app-level shortcuts', () => {
    const mod = writingShortcutUsesMeta() ? { metaKey: true } : { ctrlKey: true };
    const event = (options: KeyboardEventInit) => new KeyboardEvent('keydown', options);
    expect(writingShortcutFromEvent(event({ ...mod, key: 'B' }))).toBe('Mod-b');
    for (const options of [{ key: 'b' }, { ...mod, key: 's' }, { ...mod, altKey: true, key: 'b' },
      { ...mod, isComposing: true, key: 'b' }, { ...mod, shiftKey: true, key: 'P' }])
      expect(writingShortcutFromEvent(event(options))).toBeNull();
  });
});
