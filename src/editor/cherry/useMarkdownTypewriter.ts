import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Transaction } from '@codemirror/state';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { fullNativeMarkdownElement, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import { withNativeTextGeometry } from '../nativeMarkdownNavigation';
import { selectionChangedEvent } from './markdownSelectionTarget';
import { holdTypewriterRelayout } from '../markdownTypewriterScroll';
import type { DisplayMode } from './markdownDisplayModeOptions';
import './markdownTypewriter.css';

const anchorRatio = .4;
const navigation = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
const editing = new Set(['Enter', 'Backspace', 'Delete']);
const popup = 'dialog[open], [role="dialog"][aria-modal="true"]';

type Context = {
  enabled: boolean;
  mode: DisplayMode;
  disabled: boolean;
  parent: RefObject<HTMLElement | null>;
  view: RefObject<EditorView | null>;
  composing: RefObject<boolean>;
  store: WorkspaceStore;
};

/** W05 only owns temporary padding and local scroll, never selection or source. */
export function useMarkdownTypewriter({ enabled, mode, disabled, parent, view, composing, store }: Context) {
  const previousEnabled = useRef(false);
  useLayoutEffect(() => {
    const switchedOn = enabled && !previousEnabled.current;
    previousEnabled.current = enabled;
    const host = parent.current;
    if (!host || !enabled || disabled || (mode !== 'source' && mode !== 'split')) return;
    const doc = host.ownerDocument, win = doc.defaultView!;
    const controller = new AbortController(), { signal } = controller;
    const frame = win.requestAnimationFrame.bind(win), cancelFrame = win.cancelAnimationFrame.bind(win);
    const session = store.getState().session;
    let pending = 0, layout = 0, topPad = 0, height = 0;
    let attached: EditorView | null = null;
    const gestureRoot = host.closest('.markdown-panel') ?? host;
    const owns = (editor: EditorView) => host.contains(editor.dom) && view.current === editor &&
      store.getState().session === session && !store.getState().closing;
    const canAnchor = (editor: EditorView) => owns(editor) && !editor.state.readOnly && !composing.current &&
      !session?.composing && !editor.compositionStarted && !editor.dom.querySelector('.cm-search') && !doc.querySelector(popup);
    const cancel = () => { cancelFrame(pending); pending = 0; };
    const input = (editor: EditorView) => nativeMarkdownElement(editor) ?? editor.contentDOM;
    const typingTarget = (event: Event) => {
      const editor = view.current;
      return editor && canAnchor(editor) && event.target instanceof Node && input(editor).contains(event.target) ? editor : null;
    };
    const center = (editor: EditorView, requireFocus: boolean, attempts = 6) => {
      cancel();
      const step = () => {
        pending = 0;
        if (!canAnchor(editor) || requireFocus && !input(editor).contains(doc.activeElement)) return;
        const native = nativeMarkdownElement(editor), scroller = fullNativeMarkdownElement(editor) ?? editor.scrollDOM;
        if (!scroller.clientHeight) return;
        const selection = editor.state.selection.main;
        if (editor.state.selection.ranges.length !== 1 || !selection.empty) return;
        const pos = selection.head;
        const local = native ? pos - nativeInputOffset(native) : -1;
        const box = native && local >= 0 && local <= native.value.length
          ? withNativeTextGeometry(native, at => at(local, local + 1)) : editor.coordsAtPos(pos);
        const measured = box && (box.top + box.bottom) / 2;
        const block = scroller === native ? null : editor.lineBlockAt(pos);
        const blockTop = block ? editor.documentTop + block.top : 0;
        // A dirty virtual viewport may return a transient DOM coordinate for
        // a newly materialized line. Use the measured line block until the
        // caret rectangle belongs to that block; then anchor the soft wrap.
        const exact = measured !== null && (!block || measured >= blockTop - 2 && measured <= blockTop + block.height + 2);
        const offset = scroller.getBoundingClientRect().top + scroller.clientTop;
        const y = (exact ? measured : blockTop + editor.defaultLineHeight / 2) - offset;
        const desired = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight,
          Math.round(scroller.scrollTop + y - anchorRatio * scroller.clientHeight)));
        if (Math.abs(scroller.scrollTop - desired) > 1) scroller.scrollTo({ top: desired, behavior: 'instant' });
        if (attempts-- > 0 && (!exact || Math.abs(y - anchorRatio * scroller.clientHeight) > 2)) pending = frame(step);
      };
      pending = frame(step);
    };
    const applyPadding = () => {
      layout = 0;
      const editor = view.current;
      if (!editor || !owns(editor) || composing.current || session?.composing || editor.compositionStarted) return;
      const scroller = fullNativeMarkdownElement(editor) ?? editor.scrollDOM;
      const nextHeight = host.clientHeight || scroller.clientHeight;
      if (!nextHeight || height === nextHeight) return;
      const top = scroller.scrollTop, hadPadding = height > 0, delta = nextHeight * anchorRatio - topPad;
      height = nextHeight; topPad = height * anchorRatio;
      if (mode === 'split') holdTypewriterRelayout(host);
      host.style.setProperty('--typewriter-before', `${topPad}px`);
      host.style.setProperty('--typewriter-after', `${height - topPad}px`);
      attached = editor;
      host.dataset.markdownTypewriter = 'true';
      // Keep the same first visible row when adding/removing layout space.
      if (top > 0 || hadPadding) scroller.scrollTop = Math.max(0, top + delta);
      editor.requestMeasure();
    };
    const queueLayout = () => { if (!layout) layout = frame(applyPadding); };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      const editor = typingTarget(event);
      if (!editor) return;
      const plain = !event.altKey && !event.metaKey && !event.ctrlKey;
      if ((navigation.has(event.key) && !event.altKey && !event.shiftKey) || plain && editing.has(event.key))
        // This runs before both input dispatchers. A second frame lets the
        // textarea publish its native selection and CM complete its own reveal.
        center(editor, true);
      else if (event.ctrlKey || event.metaKey || event.altKey) cancel();
    };
    host.addEventListener('keydown', onKey, { capture: true, signal });
    host.addEventListener(selectionChangedEvent, event => {
      const update = (event as CustomEvent<ViewUpdate>).detail;
      if (!update || !canAnchor(update.view) || !input(update.view).contains(doc.activeElement)) return;
      if (update.docChanged && update.transactions.some(tx => tx.isUserEvent('input.type') && !tx.isUserEvent('input.type.compose') ||
        tx.isUserEvent('delete') || tx.isUserEvent('undo') || tx.isUserEvent('redo'))) center(update.view, true);
      else if (update.selectionSet && update.transactions.some(tx => tx.effects.length && !tx.annotation(Transaction.userEvent))) cancel();
    }, { signal });
    for (const name of ['wheel', 'pointerdown'])
      gestureRoot.addEventListener(name, cancel, { capture: true, passive: true, signal });
    host.addEventListener('compositionstart', cancel, { capture: true, signal });
    host.addEventListener('compositionend', queueLayout, { signal });
    win.addEventListener('blur', cancel, { signal });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(queueLayout);
    observer?.observe(host);
    win.addEventListener('resize', queueLayout, { signal });
    applyPadding();
    // Mounting the view may happen after the panel's layout effects. Returning
    // from reading only restores layout, not the last caret's 40% position.
    layout = frame(() => {
      applyPadding();
      if (switchedOn && view.current) center(view.current, false);
    });
    return () => {
      controller.abort(); observer?.disconnect(); cancel(); cancelFrame(layout);
      if (!host.hasAttribute('data-markdown-typewriter')) return;
      const editor = attached, scroller = editor && (fullNativeMarkdownElement(editor) ?? editor.scrollDOM);
      const top = scroller?.scrollTop ?? 0;
      if (mode === 'split') holdTypewriterRelayout(host);
      delete host.dataset.markdownTypewriter;
      host.style.removeProperty('--typewriter-before');
      host.style.removeProperty('--typewriter-after');
      if (scroller && scroller.clientHeight) scroller.scrollTop = Math.max(0, top - topPad);
      editor?.requestMeasure();
    };
  }, [enabled, mode, disabled, parent, view, composing, store]);
}
