import type { RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import { halfWidthFor, planMarkdownHalfWidth } from '../../application/markdownHalfWidth';
import { focusMarkdownInput } from '../markdownInputFocus';
import { pendingDocumentComposition } from '../pendingDocumentEdits';
import { sourceOffsetMapper } from '../sourceChanges';
import type { WorkspaceStore } from '../../state/workspace';
import type { HostMarkdownPatch } from './cherryAdapter';

type Host = {
  store: WorkspaceStore;
  view: RefObject<EditorView | null>;
  canEdit: RefObject<boolean>;
  composing: RefObject<boolean>;
  tablePatch: RefObject<HostMarkdownPatch | null>;
};

export function selectedFullWidth(editor: EditorView) {
  const { main, ranges } = editor.state.selection;
  return ranges.length === 1 && main.to === main.from + 1 && halfWidthFor(editor.state.sliceDoc(main.from, main.to)) ? main.from : null;
}

export function prepareWritingHalfWidth(host: Host, editor: EditorView, from: number, selected = false) {
  const { store, view, canEdit, composing, tablePatch } = host;
  const session = store.getState().session, content = session?.draft.content;
  const version = session?.localVersion;
  const writable = () => !!session && store.getState().session === session && view.current === editor &&
    session.localVersion === version && session.draft.content === content && !session.recoveryHold &&
    canEdit.current && !store.getState().closing && !editor.state.readOnly && !composing.current &&
    !editor.compositionStarted && !session.composing && !pendingDocumentComposition(session);
  if (content?.format !== 'markdown' || !writable()) return null;
  const state = editor.state, selection = state.selection;
  const offset = sourceOffsetMapper(content.source, state.doc);
  const patch = planMarkdownHalfWidth(content.source, offset(from), offset(from + 1), state.sliceDoc(from, from + 1));
  if (!patch) return null;
  return () => {
    if (!writable() || editor.state.doc !== state.doc || (selected && !editor.state.selection.eq(selection))) return false;
    if (!tablePatch.current?.([patch], { caretFromInsertion: 1 })) return false;
    focusMarkdownInput(editor);
    return true;
  };
}
