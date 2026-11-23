import { useEffect, useMemo, useRef } from 'react';
import { EditorView } from '@codemirror/view';
import { navigationEntries } from '../quickNavigation';
import { validMapping } from '../markdownDerived';
import { revealPreviewTarget } from '../previewDisclosureTarget';
import { blockPosition, previewBlock } from '../markdownScroll';
import { focusMarkdownInput, nativeMarkdownElement } from '../markdownInputFocus';
import { navigationHandler } from '../../application/navigationHandler';
import { useMarkdownOutline } from './useMarkdownOutline';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import { highlightQuickTarget } from './quickTargetHighlight';
import { settleLiveNavigation } from './liveNavigationViewport';

export function useQuickNavigation(model: Pick<CherryEditorPanelModel, 'analysis' | 'mode' | 'view' | 'pane' | 'store' | 'compatibleInput' | 'composing'>) {
  const { analysis, mode, view, pane, store, compatibleInput, composing } = model;
  const owner = useRef<'source' | 'preview'>('source');
  const previous = useRef<MarkdownParseResult | null>(null);
  if (analysis) previous.current = analysis;
  const projected = previous.current?.noteId === store.getState().session?.noteId ? previous.current : null;
  const entries = useMemo(() => {
    const derived = projected?.analysis.derived;
    if (!derived) return [];
    const headings = new Map(derived.outline.map(entry => [entry.start, entry]));
    const ancestors: typeof derived.outline = [];
    return navigationEntries(derived).map(entry => {
      const heading = headings.get(entry.start);
      if (heading) {
        while (ancestors.at(-1) && ancestors.at(-1)!.depth >= heading.depth) ancestors.pop();
        ancestors.push(heading);
      }
      return { ...entry, key: entry.id, depth: heading?.depth ?? 0,
        sectionPath: ancestors.map(item => item.text).join(' › ') || entry.section };
    });
  }, [projected]);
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
        revealPreviewTarget(target);
        preview.scrollTop += target.getBoundingClientRect().top - preview.getBoundingClientRect().top - 12;
        highlightQuickTarget(target);
      } else {
        const position = blockPosition(editor, entry);
        if (position === null) return false;
        editor.dispatch({ selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: 'start' }), scrollIntoView: true });
        focusMarkdownInput(editor);
        const native = nativeMarkdownElement(editor);
        highlightQuickTarget(native ?? editor.contentDOM, editor, position);
        if (mode === 'live') settleLiveNavigation(editor, position, () => view.current === editor && store.getState().session === session &&
          !store.getState().closing && !session.composing && !composing.current);
      }
      return true;
    });
  }, [analysis, mode, store, view, pane, composing]);
  return { active: current.active, entries, headings: projected?.analysis.derived?.outline ?? [] };
}
