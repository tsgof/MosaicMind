import type { KeyBinding } from '@codemirror/view';
import { markdownCommand } from '../markdownCommands';
import { writingShortcutKeys, writingShortcutOwner, type WritingShortcuts } from '../markdownShortcutSettings';

export function writingShortcutKeymap(read: () => WritingShortcuts, canWrite: () => boolean): KeyBinding[] {
  return writingShortcutKeys.map(key => ({ key, run: target => {
    if (!canWrite() || target.state.readOnly || target.composing || target.compositionStarted) return false;
    const command = writingShortcutOwner(read(), key);
    if (command) return markdownCommand(command)(target);
    // Do not let Chromium apply its own rich-editing command if the original
    // bold/italic chord was disabled or moved away from this key.
    return key === 'Mod-b' || key === 'Mod-i';
  } }));
}
