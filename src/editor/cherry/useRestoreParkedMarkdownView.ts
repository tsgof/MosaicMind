import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import type { DisplayMode } from './markdownDisplayModeOptions';
import type { parkedMarkdownView } from './parkedMarkdownView';
import { restoreWritingScroll } from './writingReaderScroll';

export function useRestoreParkedMarkdownView(resumed: RefObject<ReturnType<typeof parkedMarkdownView>>,
  view: RefObject<EditorView | null>, pane: RefObject<HTMLElement | null>, scrollSyncHeld: RefObject<boolean>,
  analysis: MarkdownParseResult | null, mode: DisplayMode) {
  const sourceRestored = useRef(false);
  useLayoutEffect(() => {
    const snapshot = resumed.current, instance = view.current;
    if (!snapshot || !instance || sourceRestored.current) return;
    sourceRestored.current = true;
    if (mode !== 'preview') instance.dispatch({ effects: snapshot.cmScroll });
    if (mode !== 'split' && mode !== 'preview') resumed.current = undefined;
    return restoreWritingScroll(instance, null, { native: snapshot.scroll.native, preview: null }, scrollSyncHeld);
  }, [mode, resumed, scrollSyncHeld, view]);
  useLayoutEffect(() => {
    const snapshot = resumed.current, instance = view.current;
    if (!snapshot || !instance || !analysis) return;
    resumed.current = undefined;
    return restoreWritingScroll(instance, pane.current, snapshot.scroll, scrollSyncHeld);
  }, [analysis, pane, resumed, scrollSyncHeld, view]);
}
