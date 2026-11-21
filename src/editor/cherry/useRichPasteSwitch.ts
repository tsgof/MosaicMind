import { useCallback, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { focusMarkdownInput, nativeMarkdownElement } from '../markdownInputFocus';
import {
  pasteIsCurrent,
  pasteSession,
  receiveRichPaste,
  switchRichPaste,
  type ActivePaste,
  type PasteFormat,
} from './richPasteEvent';
import { selectionChangedEvent } from './markdownSelectionTarget';
import type { useCherryController } from './useCherryController';

const shortcut = 'Alt+Shift+F10';
type Model = Pick<
  ReturnType<typeof useCherryController>,
  | 'view'
  | 'store'
  | 'canEdit'
  | 'composing'
  | 'pastePatch'
  | 'plainPaste'
  | 'mode'
  | 'disabled'
  | 'compatibleInput'
  | 'setNotice'
>;
export function useRichPasteSwitch({
  view,
  store,
  canEdit,
  composing,
  pastePatch,
  plainPaste,
  mode,
  disabled,
  compatibleInput,
  setNotice,
}: Model) {
  const active = useRef<ActivePaste | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [snapshot, setSnapshot] = useState<ActivePaste | null>(null);
  const show = useCallback((next: ActivePaste | null) => {
    active.current = next;
    setSnapshot(next);
  }, []);
  const context = useCallback(
    () => ({
      view: view.current,
      store,
      editable: canEdit.current,
      composing: composing.current,
      patch: pastePatch.current,
    }),
    [view, store, canEdit, composing, pastePatch],
  );
  const inBody = (item: ActivePaste, target: EventTarget | null) =>
    target instanceof Node && (item.view.contentDOM.contains(target) || target === nativeMarkdownElement(item.view));

  useLayoutEffect(() => {
    show(null);
  }, [show, mode, disabled, compatibleInput]);
  useLayoutEffect(() => {
    if (!snapshot) return;
    const { view: editor } = snapshot,
      document = editor.dom.ownerDocument,
      win = document.defaultView!;
    const listeners = new AbortController(),
      signal = listeners.signal;
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Node) || !bar.current?.contains(event.target)) show(null);
    };
    document.addEventListener('pointerdown', dismiss, { capture: true, signal });
    document.addEventListener(
      'focusin',
      (event) => {
        if (!inBody(snapshot, event.target)) dismiss(event);
      },
      { signal },
    );
    editor.dom.addEventListener('compositionstart', () => show(null), { capture: true, signal });
    const invalidate = () => {
      const item = active.current;
      if (!item || pasteIsCurrent(item, context())) return;
      const restore = bar.current?.contains(document.activeElement);
      show(null);
      if (restore)
        win.requestAnimationFrame(() => {
          const current = context();
          if (
            !active.current &&
            document.activeElement === document.body &&
            current.view === editor &&
            editor.dom.isConnected &&
            pasteSession(current) === item.session
          )
            focusMarkdownInput(editor);
        });
    };
    editor.dom.addEventListener(selectionChangedEvent, invalidate, { signal });
    const unsubscribe = store.subscribe(invalidate);
    return () => {
      listeners.abort();
      unsubscribe();
    };
  }, [context, show, snapshot, store]);

  return {
    bar,
    snapshot,
    paste(event: ClipboardEvent) {
      return receiveRichPaste(event, { ...context(), plain: plainPaste.current, notice: setNotice, show });
    },
    keyDown(event: KeyboardEvent) {
      const item = active.current,
        target = event.target as Node;
      if (!item || !pasteIsCurrent(item, context())) return;
      const fromBody = inBody(item, target),
        fromBubble = bar.current?.contains(target);
      if ((fromBody || fromBubble) && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        show(null);
        focusMarkdownInput(item.view);
      } else if (
        fromBody &&
        event.altKey &&
        event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key === 'F10'
      ) {
        const first = bar.current?.querySelector('button');
        if (!first || !first.getClientRects().length || bar.current?.style.visibility === 'hidden') return;
        event.preventDefault();
        event.stopPropagation();
        first.focus({ preventScroll: true });
      }
    },
    select(format: PasteFormat) {
      const item = active.current;
      if (!item || item !== snapshot) return;
      // Do not invalidate our own synchronous transaction while it notifies the editor/store.
      active.current = null;
      const next = switchRichPaste(item, format, context());
      show(next);
      if (!next) setNotice('本次粘贴已变化，请重新粘贴后再切换。');
      else if (next !== item) setNotice(`已切换为${format === 'text' ? '纯文本' : ' Markdown'}，可一次撤销此切换。`);
    },
    shortcut,
  };
}
