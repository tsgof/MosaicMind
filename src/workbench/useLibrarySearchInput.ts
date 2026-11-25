import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { WorkspaceStore } from '../state/workspace';

type ScrollSnapshot = { node: HTMLElement; top: number };

export function useLibrarySearchInput(store: WorkspaceStore) {
  const sidebar = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [compositionActive, setCompositionActive] = useState(false);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const lastBrowseFocus = useRef<HTMLElement | null>(null);
  const snapshot = useRef<ScrollSnapshot[] | null>(null);
  const restore = useRef(false);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => store.subscribe((state, previous) => {
    if (state.projectId === previous.projectId && state.view === previous.view) return;
    snapshot.current = null;
    lastBrowseFocus.current = null;
    restore.current = false;
    setText('');
    setQuery('');
  }), [store]);

  useLayoutEffect(() => {
    if (!restore.current || query) return;
    restore.current = false;
    for (const { node, top } of snapshot.current ?? []) if (node.isConnected) node.scrollTop = top;
    snapshot.current = null;
    if (!restoreFocus.current) return;
    const prior = lastBrowseFocus.current;
    (prior?.getClientRects().length ? prior : input.current)?.focus({ preventScroll: true });
  });

  function clear(focus = true) {
    if (composing.current) return;
    restore.current = true;
    restoreFocus.current = focus;
    setText('');
    setQuery('');
  }

  function commit(value: string) {
    const next = value.trim();
    if (!next && snapshot.current) {
      clear();
      return;
    }
    if (next && !snapshot.current) {
      const nodes = sidebar.current?.querySelectorAll<HTMLElement>('.note-library, [data-library-browse]');
      snapshot.current = [sidebar.current, ...Array.from(nodes ?? [])].flatMap(node =>
        node?.getClientRects().length ? [{ node, top: node.scrollTop }] : [],
      );
    }
    setQuery(next);
  }

  return {
    sidebar, input, composing, compositionActive, text, query, clear,
    startComposition() {
      composing.current = true;
      setCompositionActive(true);
    },
    rememberFocus(target: HTMLElement) {
      if (!snapshot.current && target.closest('[data-library-browse]')) lastBrowseFocus.current = target;
    },
    change(value: string) {
      setText(value);
      if (!composing.current) commit(value);
    },
    endComposition(value: string) {
      composing.current = false;
      setCompositionActive(false);
      setText(value);
      commit(value);
    },
    keyDown(event: KeyboardEvent<HTMLElement>) {
      if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229 || store.getState().session?.composing) return;
      if (event.key !== 'Escape' || !text || (event.target as HTMLElement).closest('dialog[open]') !== sidebar.current?.closest('dialog[open]')) return;
      event.preventDefault();
      clear();
    },
  };
}
