import { z } from 'zod';

export const writingShortcutCommands = { bold: '加粗', italic: '斜体', strike: '删除线' } as const;
export type WritingShortcutCommand = keyof typeof writingShortcutCommands;
// Deliberately exclude app/browser actions, AltGr chords, and plain input keys.
export const writingShortcutKeys = ['Mod-b', 'Mod-i', 'Mod-Shift-7', 'Mod-Shift-8', 'Mod-Shift-9'] as const;
export type WritingShortcutKey = typeof writingShortcutKeys[number];
export const defaultWritingShortcuts = { bold: 'Mod-b', italic: 'Mod-i', strike: null } as const;
const binding = z.enum(writingShortcutKeys).nullable();
export const writingShortcutsSchema = z.object({
  bold: binding.catch(defaultWritingShortcuts.bold),
  italic: binding.catch(defaultWritingShortcuts.italic),
  strike: binding.catch(defaultWritingShortcuts.strike),
}).refine(map => {
  const active = Object.values(map).filter(key => key !== null);
  return new Set(active).size === active.length;
}).catch(() => ({ ...defaultWritingShortcuts }));
export type WritingShortcuts = z.infer<typeof writingShortcutsSchema>;

export function writingShortcutOwner(map: WritingShortcuts, key: WritingShortcutKey | null) {
  return key === null ? undefined : (Object.keys(map) as WritingShortcutCommand[]).find(command => map[command] === key);
}

export function writingShortcutUsesMeta() {
  return typeof navigator !== 'undefined' && /Mac|iPad|iPhone|iPod/.test(navigator.platform);
}

export function writingShortcutLabel(key: WritingShortcutKey) {
  return key.replace('Mod', writingShortcutUsesMeta() ? '⌘' : 'Ctrl').replaceAll('-', '+').replace(/[bi]$/, char => char.toUpperCase());
}

export function writingShortcutFromEvent(event: KeyboardEvent): WritingShortcutKey | null {
  if (event.altKey || event.isComposing || event.keyCode === 229 ||
      (writingShortcutUsesMeta() ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey)) return null;
  const key = event.key.toLowerCase();
  if (!event.shiftKey) return key === 'b' || key === 'i' ? `Mod-${key}` : null;
  // Use the same character/keycode conventions as CodeMirror's shifted digit keymap.
  const digit = /^[789]$/.test(key) ? Number(key) : event.keyCode - 48;
  return digit === 7 || digit === 8 || digit === 9 ? `Mod-Shift-${digit}` : null;
}
