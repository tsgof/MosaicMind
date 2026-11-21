import type { EditorView } from '@codemirror/view';
import type { RefObject } from 'react';
import { nativeMarkdownElement } from '../nativeMarkdownInput';

export interface WritingScroll {
  preview: ScrollToOptions | null;
  native: ScrollToOptions | null;
}

export function captureWritingScroll(instance: EditorView, preview: HTMLElement | null): WritingScroll {
  const capture = (element: HTMLElement | null) => element ? { top: element.scrollTop, left: element.scrollLeft } : null;
  return { preview: capture(preview), native: capture(nativeMarkdownElement(instance)) };
}

export function holdWritingScrollSync(syncHeld: RefObject<boolean>, restore?: () => void) {
  syncHeld.current = true;
  let frame = requestAnimationFrame(() => {
    restore?.();
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => { syncHeld.current = false; });
    });
  });
  return () => { cancelAnimationFrame(frame); syncHeld.current = false; };
}

export function restoreWritingScroll(instance: EditorView, preview: HTMLElement | null, snapshot: WritingScroll, syncHeld: RefObject<boolean>) {
  // Let CM apply its own scroll snapshot first, then let queued events drain.
  return holdWritingScrollSync(syncHeld, () => {
    if (snapshot.preview) preview?.scrollTo?.(snapshot.preview);
    if (snapshot.native) nativeMarkdownElement(instance)?.scrollTo?.(snapshot.native);
  });
}
