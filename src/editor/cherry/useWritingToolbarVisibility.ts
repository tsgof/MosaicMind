import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { documentCommandAvailability } from '../../workbench/documentCommands';
import type { WorkbenchCommand } from '../../workbench/commands';
import { focusMarkdownInput, nativeMarkdownElement } from '../markdownInputFocus';
import { pendingDocumentComposition, pendingDocumentEdit } from '../pendingDocumentEdits';
import { holdWritingScrollSync } from './writingReaderScroll';

export function useWritingToolbarVisibility({ store, view, pane, composing, scrollSyncHeld, setNotice }: {
  store: WorkspaceStore;
  view: RefObject<EditorView | null>;
  pane: RefObject<HTMLElement | null>;
  composing: RefObject<boolean>;
  scrollSyncHeld: RefObject<boolean>;
  setNotice(message: string): void;
}) {
  const [visible, setVisible] = useState(true);
  const pending = useRef<{ positions: { node: HTMLElement; left: number; top: number }[]; focused: Element | null; editor: EditorView } | null>(null);
  useLayoutEffect(() => {
    const snapshot = pending.current;
    pending.current = null;
    if (!snapshot) return;
    const release = holdWritingScrollSync(scrollSyncHeld);
    const doc = snapshot.editor.dom.ownerDocument;
    if (snapshot.focused && !snapshot.focused.isConnected && doc.activeElement === doc.body && snapshot.editor === view.current)
      focusMarkdownInput(snapshot.editor);
    for (const { node, left, top } of snapshot.positions) {
      if (node.isConnected) node.scrollTo({ left, top, behavior: 'instant' });
    }
    return release;
  }, [visible, scrollSyncHeld, view]);

  function blocked() {
    const { session, closing, busy } = store.getState(), editor = view.current;
    if (!session || !editor || closing || busy) return '当前编辑器不可操作';
    if (composing.current || editor.compositionStarted || session.composing || pendingDocumentComposition(session))
      return '请先完成当前候选输入';
    return pendingDocumentEdit(session);
  }

  function toggle() {
    const reason = blocked(), editor = view.current;
    if (reason || !editor) { if (reason) setNotice(reason); return; }
    pending.current = { editor, focused: editor.dom.ownerDocument.activeElement,
      positions: [editor.scrollDOM, nativeMarkdownElement(editor), pane.current]
        .flatMap(node => node ? [{ node, left: node.scrollLeft, top: node.scrollTop }] : []) };
    setVisible(!visible);
  }

  const command: WorkbenchCommand = {
    id: 'markdown-writing-toolbar-visibility', label: visible ? '隐藏写作工具栏' : '显示写作工具栏',
    canExecute: context => {
      const available = documentCommandAvailability(store, context);
      return available === true ? blocked() || true : available;
    },
    execute: toggle,
  };
  return { visible, toggle, command };
}
