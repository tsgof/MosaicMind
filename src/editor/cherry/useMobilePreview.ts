import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useStore } from 'zustand';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import type { DocumentSession } from '../documentSession';
import { validMapping } from '../markdownDerived';
import { pendingDocumentComposition, pendingDocumentEdit } from '../pendingDocumentEdits';
import { capturePreviewModeScroll, restorePreviewModeScroll } from './editorModeScroll';
import type { DisplayMode } from './markdownDisplayModeOptions';
import { holdWritingScrollSync } from './writingReaderScroll';

// A view choice belongs to an in-memory document session, including parked tabs.
// No preference, draft, preview parser state or save operation is written.
const mobileSessions = new WeakSet<DocumentSession>();

export function useMobilePreview({ store, mode, view, pane, analysisRef, syncHeld, composing, previewActive, setNotice }: {
  store: WorkspaceStore;
  mode: DisplayMode;
  view: RefObject<EditorView | null>;
  pane: RefObject<HTMLElement | null>;
  analysisRef: RefObject<MarkdownParseResult | null>;
  syncHeld: RefObject<boolean>;
  composing: RefObject<boolean>;
  previewActive: RefObject<boolean>;
  setNotice(message: string): void;
}) {
  const session = useStore(store, state => state.session);
  const [, changed] = useState(0);
  const visible = mode === 'split' || mode === 'preview';
  const enabled = visible && !!session && mobileSessions.has(session);
  const queued = useRef<{
    session: DocumentSession;
    version: number;
    editor: EditorView;
    element: HTMLElement;
    top: number;
    result: MarkdownParseResult | null;
    anchor: ReturnType<typeof capturePreviewModeScroll> | null;
  } | null>(null);

  useLayoutEffect(() => {
    const next = queued.current;
    queued.current = null;
    if (!visible || !next || next.session !== session || next.version !== session.localVersion ||
        store.getState().session !== session || next.editor !== view.current || next.element !== pane.current) return;
    // The temporary relayout scroll must not move the source column. Release the
    // same split sync guard once the existing anchor reconciler finishes.
    const release = mode === 'split' ? holdWritingScrollSync(syncHeld) : undefined;
    const blocks = next.result === analysisRef.current ? next.result?.analysis.derived?.blocks : undefined;
    const stop = blocks && next.anchor
      ? restorePreviewModeScroll(next.editor, next.element, blocks, next.anchor) : null;
    if (!stop) next.element.scrollTop = next.top;
    return () => { stop?.(); release?.(); };
  }, [enabled, mode, visible, session, store, pane, view, analysisRef, syncHeld]);

  const toggle = () => {
    const state = store.getState(), editor = view.current, element = pane.current;
    if (!visible || !session || state.session !== session || state.closing || !editor || !element) return;
    if (composing.current || editor.compositionStarted || pendingDocumentComposition(session)) {
      setNotice('请完成当前候选输入后切换预览宽度。');
      return;
    }
    const pending = pendingDocumentEdit(session, 'mode');
    if (pending) { setNotice(pending); return; }
    const result = analysisRef.current;
    const blocks = validMapping(result, session.noteId, session.localVersion) ? result?.analysis.derived?.blocks : undefined;
    queued.current = { session, version: session.localVersion, editor, element, result, top: element.scrollTop,
      anchor: blocks ? capturePreviewModeScroll(editor, element, blocks) : null };
    previewActive.current = true;
    if (mobileSessions.has(session)) mobileSessions.delete(session);
    else mobileSessions.add(session);
    setNotice('');
    changed(value => value + 1);
  };
  return { visible: visible && !!session, enabled, toggle };
}
