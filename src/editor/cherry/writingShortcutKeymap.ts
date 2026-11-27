import type { KeyBinding, Command } from '@codemirror/view';
import { formatMarkdown, type MarkdownFormatAction } from '../markdownFormatting';
import { writingShortcutKeys, writingShortcutOwner, writingShortcutUsesMeta, type WritingShortcutCommand } from '../markdownShortcutSettings';
import type { MarkdownAppearance } from '../markdownSettings';

const actions = {
  bold: { kind: 'basic', command: 'bold' }, italic: { kind: 'basic', command: 'italic' },
  strike: { kind: 'basic', command: 'strike' }, fence: { kind: 'basic', command: 'fence' },
  heading1: { kind: 'heading', level: 1 }, heading2: { kind: 'heading', level: 2 }, heading3: { kind: 'heading', level: 3 },
  heading4: { kind: 'heading', level: 4 }, heading5: { kind: 'heading', level: 5 },
  underline: { kind: 'inline', style: 'underline' }, math: { kind: 'math', block: false },
  size12: { kind: 'size', size: '12' }, size18: { kind: 'size', size: '18' },
  size24: { kind: 'size', size: '24' }, size32: { kind: 'size', size: '32' },
} satisfies Record<Exclude<WritingShortcutCommand, 'find' | 'replace' | 'linkTemplate' | 'insertResources'>, MarkdownFormatAction>;
const commands = Object.fromEntries(Object.entries(actions).map(([id, action]) => [id, formatMarkdown(action)])) as
  Record<keyof typeof actions, ReturnType<typeof formatMarkdown>>;

export function writingShortcutKeymap(read: () => Pick<MarkdownAppearance, 'writingShortcutsEnabled' | 'writingShortcuts'>,
  canWrite: () => boolean, linkTemplate: Command, insertResources: Command): KeyBinding[] {
  return writingShortcutKeys.filter(key => !writingShortcutUsesMeta() || !key.startsWith('Alt-')).map(key => ({ key, run: target => {
    if (!canWrite() || target.state.readOnly || target.composing || target.compositionStarted) return false;
    const { writingShortcutsEnabled, writingShortcuts } = read();
    const command = writingShortcutsEnabled && writingShortcutOwner(writingShortcuts, key);
    if (command === 'linkTemplate') return linkTemplate(target);
    if (command === 'insertResources') return insertResources(target);
    if (command && command !== 'find' && command !== 'replace' && commands[command](target)) return true;
    // Do not let Chromium apply its own rich-editing command if the original
    // bold/italic chord was disabled or moved away from this key.
    return key === 'Mod-b' || key === 'Mod-i';
  } }));
}
