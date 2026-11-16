import { useEffect, useMemo, useRef } from 'react';
import { EditorView } from '@codemirror/view';
import { navigationEntries } from '../quickNavigation';
import { validMapping } from '../markdownDerived';
import { blockPosition, previewBlock } from '../markdownScroll';
import { focusMarkdownInput, nativeMarkdownElement } from '../markdownInputFocus';
import { navigationHandler } from '../../application/navigationHandler';
import { useMarkdownOutline } from './useMarkdownOutline';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import { highlightQuickTarget } from './quickTargetHighlight';

export function useQuickNavigation(model: Pick<CherryEditorPanelModel, 'analysis' | 'mode' | 'view' | 'pane' | 'store' | 'compatibleInput' | 'composing'>) {
  const { analysis, mode, view, pane, store, compatibleInput, composing } = model;
  const owner = useRef<'source' | 'preview'>('source');
  const previous = useRef<MarkdownParseResult | null>(null);
  if (analysis) previous.current = analysis;
  const projected = previous.current?.noteId === store.getState().session?.noteId ? previous.current : null;
  const entries = useMemo(() => (projected?.analysis.derived ? navigationEntries(projected.analysis.derived) : [])
    .map(entry => ({ ...entry, key: entry.id, depth: entry.type === 'heading' ? 1 : 0 })), [projected]);
  const current = useMarkdownOutline({ analysis, mode, view, pane, store, compatibleInput, navigationEntries: entries, owner });
  useEffect(() => {
    const s = store.getState().session, derived = analysis?.analysis.derived;
    if (!s || !derived || !validMapping(analysis, s.noteId, s.localVersion)) return;
    return navigationHandler(store).publish(derived, entry => {
      const editor = view.current, preview = pane.current, session = store.getState().session;
      if (!editor || !session || session.composing || composing.current || editor.compositionStarted || store.getState().closing ||
        document.querySelector('dialog[open]') || !validMapping(analysis, session.noteId, session.localVersion)) return false;
      const side = mode === 'preview' ? 'preview' : mode === 'split' ? owner.current : 'source';
      if (side === 'preview') {
        const target = preview && previewBlock(preview, entry);
        if (!target || !preview || preview.querySelector('[role="alert"]')) return false;
        preview.scrollTop += target.getBoundingClientRect().top - preview.getBoundingClientRect().top - 12;
        highlightQuickTarget(target);
      } else {
        const position = blockPosition(editor, entry);
        if (position === null) return false;
        editor.dispatch({ selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: 'start' }), scrollIntoView: true });
        focusMarkdownInput(editor);
        const native = nativeMarkdownElement(editor);
        highlightQuickTarget(native ?? editor.contentDOM, editor, position);
      }
      return true;
    });
  }, [analysis, mode, store, view, pane, composing]);
  return { active: current.active, entries, headings: projected?.analysis.derived?.outline ?? [] };
}
