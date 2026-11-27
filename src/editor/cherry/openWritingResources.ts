import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { nativeMarkdownElement } from '../markdownInputFocus';
import { pendingDocumentComposition } from '../pendingDocumentEdits';

export function openWritingResources(store: WorkspaceStore, editor: EditorView | null, fromShortcut = false) {
  const { resourceTasks, closing, busy, session } = store.getState();
  if (!editor || !session || closing || busy || editor.state.readOnly || editor.composing ||
      editor.compositionStarted || session.composing || pendingDocumentComposition(session)) return false;
  if (fromShortcut) {
    const focused = editor.dom.ownerDocument.activeElement;
    if (focused !== editor.contentDOM && focused !== nativeMarkdownElement(editor)) return false;
  }
  const tasks = resourceTasks.getState();
  if (tasks.phase === 'idle') void tasks.choose(); else tasks.show();
  return true;
}
