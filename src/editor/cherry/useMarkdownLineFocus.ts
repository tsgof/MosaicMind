import { useLayoutEffect, type RefObject } from 'react';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { fullNativeMarkdownElement, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import { withNativeTextGeometry } from '../nativeMarkdownNavigation';
import type { DisplayMode } from './markdownDisplayModeOptions';
import { selectionChangedEvent } from './markdownSelectionTarget';
import './markdownLineFocus.css';

type Context = {
  enabled: boolean;
  mode: DisplayMode;
  disabled: boolean;
  parent: RefObject<HTMLElement | null>;
  view: RefObject<EditorView | null>;
  composing: RefObject<boolean>;
};

const bandStart = '--markdown-focus-line-start';
const bandEnd = '--markdown-focus-line-end';

/** Paint only. Never dispatch, change the selection, or adjust a scroll anchor. */
export function useMarkdownLineFocus({ enabled, mode, disabled, parent, view, composing }: Context) {
  useLayoutEffect(() => {
    const source = parent.current;
    if (!enabled || disabled || !source || (mode !== 'source' && mode !== 'split')) return;
    const host = source, win = host.ownerDocument.defaultView!;
    const controller = new AbortController(), { signal } = controller;
    const contrast = win.matchMedia('(forced-colors: active), (prefers-contrast: more)');
    const painted = new Set<HTMLElement>();
    let pending = 0, compositionActive = false;
    let nativeRow: { input: HTMLTextAreaElement; doc: Text; local: number; top: number; bottom: number } | undefined;
    function clear() {
      for (const element of painted) {
        delete element.dataset.markdownFocusLine;
        element.style.removeProperty(bandStart);
        element.style.removeProperty(bandEnd);
      }
      painted.clear();
    }
    function update() {
      pending = 0;
      const editor = view.current;
      if (!editor || !host.contains(editor.dom) || contrast.matches || compositionActive || composing.current ||
        editor.compositionStarted || editor.state.readOnly) return clear();
      const { main, ranges } = editor.state.selection;
      if (!main.empty || ranges.length !== 1) return clear();
      const native = nativeMarkdownElement(editor);
      const fullNative = fullNativeMarkdownElement(editor);
      const scroller = fullNative ?? editor.scrollDOM;
      if (!scroller.clientHeight) return clear();
      const pane = scroller.getBoundingClientRect();
      const local = native ? main.head - nativeInputOffset(native) : -1;
      let row: { top: number; bottom: number } | null;
      if (fullNative && nativeRow?.input === fullNative && nativeRow.local === local && nativeRow.doc === editor.state.doc) {
        // Pure scrolling moves the old row; don't mirror the entire textarea again.
        const shift = pane.top - fullNative.scrollTop;
        row = { top: nativeRow.top + shift, bottom: nativeRow.bottom + shift };
      } else if (native && local >= 0 && local <= native.value.length) {
        row = withNativeTextGeometry(native, at => at(local, Math.min(local + 1, native.value.length)));
        if (fullNative) {
          const shift = fullNative.scrollTop - pane.top;
          nativeRow = { input: fullNative, doc: editor.state.doc, local, top: row.top + shift, bottom: row.bottom + shift };
        }
      } else row = editor.coordsAtPos(main.head);
      if (!row || row.bottom <= pane.top || row.top >= pane.top + scroller.clientHeight) return clear();
      const surfaces = fullNative ? [fullNative] : native ? [editor.contentDOM, native] : [editor.contentDOM];
      if ([...painted].some(element => !surfaces.includes(element))) clear();
      const offsets = surfaces.map(element => ({ element, top: element.getBoundingClientRect().top }));
      for (const { element, top } of offsets) {
        element.style.setProperty(bandStart, `${row.top - top}px`);
        element.style.setProperty(bandEnd, `${row.bottom - top}px`);
        element.dataset.markdownFocusLine = '';
        painted.add(element);
      }
    }
    function schedule() { if (!pending) pending = win.requestAnimationFrame(update); }
    for (const name of [selectionChangedEvent, 'focusin', 'scroll'])
      host.addEventListener(name, schedule, { capture: true, passive: true, signal });
    function layout() { nativeRow = undefined; schedule(); }
    host.addEventListener('markdown-reading-layout', layout, { signal });
    host.addEventListener('compositionstart', () => { compositionActive = true; clear(); }, { capture: true, signal });
    host.addEventListener('compositionend', () => { compositionActive = false; layout(); }, { signal });
    contrast.addEventListener('change', schedule, { signal });
    const resize = new ResizeObserver(layout);
    resize.observe(host);
    schedule();
    return () => { controller.abort(); resize.disconnect(); win.cancelAnimationFrame(pending); clear(); };
  }, [enabled, mode, disabled, parent, view, composing]);
}
