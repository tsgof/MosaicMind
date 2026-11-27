import { writingShortcutUsesMeta } from '../markdownShortcutSettings';

// These commands are already provided by CodeMirror's standardKeymap.
export function builtinWordShortcutRows() {
  const mod = writingShortcutUsesMeta() ? '⌥' : 'Ctrl';
  return [
    ['按词语向左选中', `${mod}+⇧+←`],
    ['按词语向右选中', `${mod}+⇧+→`],
    ['按词语删除', `${mod}+Backspace`],
  ];
}

export function isBuiltinWordEditKey(event: KeyboardEvent) {
  if (event.metaKey || (writingShortcutUsesMeta() ? !event.altKey || event.ctrlKey : !event.ctrlKey || event.altKey)) return false;
  return event.key === 'Backspace' || event.code === 'Backspace' || event.shiftKey &&
    (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.code === 'ArrowLeft' || event.code === 'ArrowRight');
}
