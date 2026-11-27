import { copyLineDown, moveLineDown, moveLineUp, selectLine } from '@codemirror/commands';
import type { EditorView, KeyBinding } from '@codemirror/view';

// Cherry Markdown 0.11.13 Editor.js / built-in shortcut panel (Apache-2.0).
// Commands are the existing CodeMirror implementations, not a new write path.
export const builtinLineShortcuts = [
  { key: 'Mod-Shift-d', label: '复制并粘贴一行', display: 'D', run: copyLineDown },
  { key: 'Mod-Shift-ArrowUp', label: '与上行互换', display: '↑', run: moveLineUp },
  { key: 'Mod-Shift-ArrowDown', label: '与下行互换', display: '↓', run: moveLineDown },
] as const;

export function builtinLineShortcutKeymap(canSelect: () => boolean, canWrite: () => boolean): KeyBinding[] {
  return [
    ...builtinLineShortcuts.map(({ key, run }) => ({ key, run: (target: EditorView) =>
      canSelect() && canWrite() && !target.composing && !target.state.readOnly && run(target),
    })),
    { key: 'Mod-l', run: target => canSelect() && !target.composing && selectLine(target) },
  ];
}
