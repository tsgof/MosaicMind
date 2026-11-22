import { Bold, Code2, Ellipsis, Italic, Link2, Strikethrough } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { VectorButton } from '../../ui/VectorButton';
import { focusMarkdownInput, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import type { MarkdownCommand } from '../markdownCommands';
import { proseSelection, selectionChangedEvent, selectionToolbarPosition } from './markdownSelectionTarget';
import type { useCherryController } from './useCherryController';
import './markdownSelectionToolbar.css';

type Context = Pick<ReturnType<typeof useCherryController>, 'view' | 'store' | 'composing' | 'canEdit' | 'run'>;
type Snapshot = { editor: EditorView; doc: EditorState['doc']; anchor: number; head: number; sessionId: string; version: number };
const modal = 'dialog[open], [role="dialog"][aria-modal="true"]';
const basic = [ ['bold', '加粗', Bold], ['italic', '斜体', Italic], ['link', '插入链接', Link2] ] as const;
const extra = [ ['strike', '删除线', Strikethrough], ['inlineCode', '行内代码', Code2] ] as const;

export function MarkdownSelectionToolbar({ store, view, canEdit, composing, run }: Context) {
  const layer = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null);
  const active = useRef<Snapshot | null>(null), focusIndex = useRef<number | null>(null);
  const [position, setPosition] = useState<ReturnType<typeof selectionToolbarPosition>>(null);
  const [more, setMore] = useState(false);

  function eligible() {
    const editor = view.current, { session, closing } = store.getState();
    if (!editor || !session || closing || !canEdit.current || composing.current || session.composing || editor.compositionStarted || editor.state.readOnly) return null;
    const mode = editor.dom.closest('.markdown-panes')?.getAttribute('data-mode');
    if (mode !== 'source' && mode !== 'split' || editor.dom.querySelector('.cm-search') || editor.dom.ownerDocument.querySelector(modal)) return null;
    return { editor, session };
  }

  function isCurrent(item: Snapshot) {
    const current = eligible();
    if (!current || current.editor !== item.editor || current.session.sessionId !== item.sessionId || current.session.localVersion !== item.version || item.doc !== item.editor.state.doc) return false;
    const { main, ranges } = item.editor.state.selection, input = nativeMarkdownElement(item.editor);
    return ranges.length === 1 && main.anchor === item.anchor && main.head === item.head && (!input || (
      nativeInputOffset(input) + input.selectionStart === main.from && nativeInputOffset(input) + input.selectionEnd === main.to && (input.selectionDirection === 'backward') === (main.anchor > main.head)));
  }

  function dismiss(returnFocus = false) {
    const item = active.current;
    active.current = null; focusIndex.current = null;
    setPosition(null); setMore(false);
    if (returnFocus && item && item.editor === view.current && canEdit.current) focusMarkdownInput(item.editor);
  }

  useLayoutEffect(() => {
    const buttons = bar.current?.querySelectorAll('button');
    if (buttons && focusIndex.current !== null) buttons[focusIndex.current]?.focus({ preventScroll: true });
    focusIndex.current = null;
  }, [position, more]);

  useEffect(() => {
    const host = layer.current, source = host?.parentElement;
    if (!host || !source) return;
    const document = source.ownerDocument, win = document.defaultView!;
    const listeners = new AbortController(), signal = listeners.signal;
    let pressed = false, frame = 0, positioning = 0;
    const inBody = (target: EventTarget | null) => {
      const editor = view.current;
      return editor && source.contains(editor.dom) && target instanceof Node && (editor.contentDOM.contains(target) || target === nativeMarkdownElement(editor));
    };
    const hasToolbarFocus = () => !!bar.current?.contains(document.activeElement);
    const show = (keyboard: boolean) => {
      const current = eligible();
      if (!current || !inBody(document.activeElement)) return false;
      const { editor, session } = current, range = proseSelection(editor.state);
      if (!range) return false;
      const item = { editor, doc: editor.state.doc, anchor: range.anchor, head: range.head, sessionId: session.sessionId, version: session.localVersion };
      if (!isCurrent(item)) return false;
      const next = selectionToolbarPosition(editor, host);
      if (!next) return false;
      active.current = item; focusIndex.current = keyboard ? 0 : null;
      setMore(false); setPosition(next);
      return true;
    };
    const resize = () => {
      if (!active.current || positioning) return;
      positioning = win.requestAnimationFrame(() => {
        positioning = 0;
        const item = active.current;
        if (!item) return;
        const next = isCurrent(item) && selectionToolbarPosition(item.editor, host);
        if (next) setPosition(next); else dismiss(hasToolbarFocus());
      });
    };
    const cancelPointer = () => { pressed = false; win.cancelAnimationFrame(frame); frame = 0; };
    const invalidate = () => {
      if (active.current && !isCurrent(active.current)) {
        // The editor may be notifying us during dispatch. Do not re-enter it to focus.
        const item = active.current, focused = hasToolbarFocus();
        dismiss();
        if (focused) queueMicrotask(() => {
          if (document.activeElement === document.body && eligible()?.editor === item.editor) focusMarkdownInput(item.editor);
        });
      }
    };
    document.addEventListener('mousedown', event => {
      if (bar.current?.contains(event.target as Node)) return;
      cancelPointer();
      if (active.current) dismiss();
      pressed = event.button === 0 && !event.altKey && !!inBody(event.target);
    }, { capture: true, signal });
    document.addEventListener('mouseup', event => {
      if (!pressed || event.button !== 0) return;
      cancelPointer();
      if (!inBody(event.target)) return;
      // CodeMirror and the textarea must finish syncing their real selection first.
      frame = win.requestAnimationFrame(() => { frame = 0; show(false); });
    }, { capture: true, signal });
    source.addEventListener('keydown', event => {
      if (!inBody(event.target) || event.isComposing || event.keyCode === 229 || composing.current || view.current?.compositionStarted) return;
      const shortcut = event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && event.key === 'F10';
      if (shortcut && show(true) || event.key === 'Escape' && active.current) {
        if (!shortcut) dismiss(true);
        event.preventDefault(); event.stopPropagation();
      } else if (!['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) {
        cancelPointer();
        if (active.current) dismiss();
      }
    }, { capture: true, signal });
    source.addEventListener('compositionstart', () => { cancelPointer(); if (active.current) dismiss(); }, { capture: true, signal });
    source.addEventListener(selectionChangedEvent, invalidate, { signal });
    source.addEventListener('markdown-reading-layout', resize, { signal });
    document.addEventListener('focusin', event => {
      if (!inBody(event.target) && !bar.current?.contains(event.target as Node)) { cancelPointer(); if (active.current) dismiss(); }
    }, { signal });
    document.addEventListener('scroll', event => {
      const target = event.target;
      if (target === document || target instanceof Node && (source.contains(target) || target.contains(source))) resize();
    }, { capture: true, signal });
    win.addEventListener('blur', () => { cancelPointer(); if (active.current) dismiss(); }, { signal });
    win.addEventListener('resize', resize, { signal });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(source);
    const unsubscribe = store.subscribe(invalidate);
    return () => { listeners.abort(); observer?.disconnect(); unsubscribe(); cancelPointer(); win.cancelAnimationFrame(positioning); active.current = null; };
    // The listeners only read the stable controller refs and the current workspace snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, view, canEdit, composing]);

  const apply = (command: MarkdownCommand) => {
    const item = active.current;
    if (!item || !isCurrent(item)) { dismiss(); return; }
    dismiss();
    run({ kind: 'basic', command });
  };

  return <div ref={layer} className="markdown-selection-layer">
    {position && <div ref={bar} className="markdown-selection-toolbar" role="toolbar" aria-label="选区格式" aria-keyshortcuts="Alt+F10" style={position}
      onMouseDown={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(true); return; }
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const buttons = Array.from(event.currentTarget.querySelectorAll('button')), index = buttons.indexOf(event.target as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
        event.preventDefault(); buttons[next]?.focus();
      }}>
      {(more ? extra : basic).map(([command, label, Icon]) => <VectorButton key={command} type="button" tabIndex={-1} aria-label={label} title={label} onClick={() => apply(command)}><Icon size={16} aria-hidden="true" /></VectorButton>)}
      <VectorButton type="button" tabIndex={-1} aria-label={more ? '返回常用格式' : '更多格式'} title={more ? '返回常用格式' : '更多格式'} aria-expanded={more} onClick={() => {
        if (!active.current || !isCurrent(active.current)) { dismiss(); return; }
        if (bar.current?.contains(document.activeElement)) focusIndex.current = more ? basic.length : 0;
        setMore(!more);
      }}><Ellipsis size={18} aria-hidden="true" /></VectorButton>
    </div>}
  </div>;
}
