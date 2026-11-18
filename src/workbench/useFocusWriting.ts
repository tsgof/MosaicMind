import { useLayoutEffect, useRef, useState } from 'react';
import type { WorkspaceStore } from '../state/workspace';
import './focusWriting.css';

export function useFocusWriting(store: WorkspaceStore, noteVisible: boolean) {
  const [focused, setFocused] = useState(false);
  const scroll = useRef<{ node: HTMLElement; left: number; top: number }[]>([]);
  const active = focused && noteVisible;
  useLayoutEffect(() => {
    for (const { node, left, top } of scroll.current) {
      if (node.isConnected) node.scrollTo({ left, top, behavior: 'instant' });
    }
    scroll.current = [];
  }, [active]);
  function toggle() {
    if (!noteVisible || store.getState().session?.composing || document.querySelector('dialog[open]')) return;
    scroll.current = [...document.querySelectorAll<HTMLElement>('.editor-host-frame:not([hidden]) :is(.cm-scroller,.markdown-native-input,.markdown-preview-pane,.tiptap)')]
      .map(node => ({ node, left: node.scrollLeft, top: node.scrollTop }));
    setFocused(value => !value);
  }
  return { active, toggle };
}
