import { z } from 'zod';

export const writingShortcutCommands = {
  bold: '加粗', italic: '斜体', strike: '删除线',
  heading1: '一级标题', heading2: '二级标题', heading3: '三级标题', heading4: '四级标题', heading5: '五级标题',
  fence: '代码块', math: '行内公式', underline: '下划线', linkTemplate: '插入链接模板',
  insertResources: '插入图片或附件…',
  find: '当前文档查找', replace: '当前文档替换',
  size12: '选区字号 12px', size18: '选区字号 18px', size24: '选区字号 24px', size32: '选区字号 32px',
} as const;
export type WritingShortcutCommand = keyof typeof writingShortcutCommands;
// Deliberately exclude app/browser actions, AltGr chords, and plain input keys.
export const defaultSearchShortcuts = { find: 'Mod-f', replace: 'Mod-h' } as const;
const reservedSearchKeys = { 'Mod-f': 'find', 'Mod-h': 'replace' } as const;
const altDigitKeys = ['Alt-1', 'Alt-2', 'Alt-3', 'Alt-4'] as const;
export const writingShortcutKeys = ['Mod-b', 'Mod-i', 'Mod-f', 'Mod-h', ...altDigitKeys, 'Mod-Shift-1', 'Mod-Shift-2', 'Mod-Shift-3',
  'Mod-Shift-4', 'Mod-Shift-5', 'Mod-Shift-6', 'Mod-Shift-7', 'Mod-Shift-8', 'Mod-Shift-9', 'Mod-Shift-y'] as const;
export type WritingShortcutKey = typeof writingShortcutKeys[number];
export const defaultWritingShortcuts = { bold: 'Mod-b', italic: 'Mod-i', strike: null,
  heading1: null, heading2: null, heading3: null, heading4: null, heading5: null, fence: null, math: null, underline: null, linkTemplate: null,
  ...defaultSearchShortcuts, size12: null, size18: null, size24: null, size32: null, insertResources: null } as const;
const binding = z.enum(writingShortcutKeys).nullable();
const unbound = binding.catch(null);
export const writingShortcutsSchema = z.object({
  bold: binding.catch(defaultWritingShortcuts.bold),
  italic: binding.catch(defaultWritingShortcuts.italic),
  strike: unbound, heading1: unbound, heading2: unbound, heading3: unbound, heading4: unbound, heading5: unbound,
  fence: unbound, math: unbound, underline: unbound, linkTemplate: unbound, insertResources: unbound,
  find: binding.catch(defaultSearchShortcuts.find), replace: binding.catch(defaultSearchShortcuts.replace),
  size12: unbound, size18: unbound, size24: unbound, size32: unbound,
}).refine(map => {
  const active = Object.values(map).filter(key => key !== null);
  return new Set(active).size === active.length && Object.entries(map).every(([id, key]) =>
    !key || !reservedSearchOwner(key) || reservedSearchOwner(key) === id);
}).catch(() => ({ ...defaultWritingShortcuts }));
export type WritingShortcuts = z.infer<typeof writingShortcutsSchema>;

export function reservedSearchOwner(key: WritingShortcutKey) {
  return key === 'Mod-f' || key === 'Mod-h' ? reservedSearchKeys[key] : undefined;
}

export function effectiveSearchShortcut(map: WritingShortcuts, enabled: boolean, command: keyof typeof defaultSearchShortcuts) {
  return (enabled ? map : defaultSearchShortcuts)[command];
}

export function writingShortcutOwner(map: WritingShortcuts, key: WritingShortcutKey | null) {
  return key === null ? undefined : (Object.keys(map) as WritingShortcutCommand[]).find(command => map[command] === key);
}

export function writingShortcutUsesMeta() {
  return typeof navigator !== 'undefined' && /Mac|iPad|iPhone|iPod/.test(navigator.platform);
}

export function writingShortcutLabel(key: WritingShortcutKey) {
  return key.replace('Mod', writingShortcutUsesMeta() ? '⌘' : 'Ctrl').replaceAll('-', '+').replace(/[a-z]$/, char => char.toUpperCase());
}

export function writingShortcutFromEvent(event: KeyboardEvent): WritingShortcutKey | null {
  return event.isComposing || event.keyCode === 229 ? null : writingShortcutChord(event);
}

export function writingShortcutChord(event: KeyboardEvent): WritingShortcutKey | null {
  if (event.getModifierState('AltGraph')) return null;
  if (event.altKey) return !writingShortcutUsesMeta() && !event.ctrlKey && !event.metaKey && !event.shiftKey
    ? altDigitKeys.find(chord => chord === `Alt-${event.key}`) ?? null : null;
  if (writingShortcutUsesMeta() ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return null;
  const key = event.key.toLowerCase();
  if (!event.shiftKey) return key === 'b' || key === 'i' || key === 'f' || key === 'h' ? `Mod-${key}` : null;
  if (key === 'y') return 'Mod-Shift-y';
  // Use the same character/keycode conventions as CodeMirror's shifted digit keymap.
  const digit = /^[1-9]$/.test(key) ? key : String(event.keyCode - 48);
  return writingShortcutKeys.find(chord => chord === `Mod-Shift-${digit}`) ?? null;
}
