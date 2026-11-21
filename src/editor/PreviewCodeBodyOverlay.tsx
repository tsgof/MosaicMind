import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate } from '@floating-ui/react';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { revealCodeEvent } from './previewCodeMatch';

import { findCodeBodyAnchor } from './previewCodeBodyEditing';

type Props = {
  pane: HTMLElement; blockFrom: number; text: string; renderedVersion: number | undefined;
  stale: boolean; error: string;
  input(text: string): void; composition(active: boolean): void;
  close(focus: boolean): boolean; history(redo: boolean): void;
};

export function PreviewCodeBodyOverlay(props: Props) {
  const { pane, blockFrom, renderedVersion, stale, text, error } = props;
  const recovering = !!error;
  const shell = useRef<HTMLDivElement>(null), inputHost = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView>(null), latest = useRef(props);
  latest.current = props;

  useLayoutEffect(() => {
    let composition = false, timer: ReturnType<typeof setTimeout> | undefined;
    const view = new EditorView({ parent: inputHost.current!, state: EditorState.create({ doc: text, extensions: [
      lineNumbers(), EditorView.lineWrapping,
      EditorView.contentAttributes.of({ role: 'textbox', 'aria-label': '代码块正文（实时写回）', 'aria-multiline': 'true', spellcheck: 'false' }),
      Prec.highest(keymap.of([
        { key: 'Escape', run: () => { if (!composition && !view.compositionStarted) latest.current.close(true); return true; } },
        { key: 'Mod-z', run: () => { if (!composition) latest.current.history(false); return true; } },
        { key: 'Mod-Shift-z', run: () => { if (!composition) latest.current.history(true); return true; } },
        { key: 'Ctrl-y', run: () => { if (!composition) latest.current.history(true); return true; } },
      ])),
      keymap.of([...defaultKeymap, indentWithTab]),
      EditorView.updateListener.of(update => {
        if (update.docChanged && !composition && !update.view.compositionStarted) latest.current.input(update.state.doc.toString());
      }),
      EditorView.domEventHandlers({
        compositionstart() { clearTimeout(timer); composition = true; latest.current.composition(true); },
        compositionend(_event, view) {
          // Read after CodeMirror has observed the browser's final composition mutation.
          timer = setTimeout(() => {
            composition = false;
            latest.current.composition(false);
            latest.current.input(view.state.doc.toString());
          }, 0);
        },
      }),
    ] }) });
    editor.current = view;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !shell.current?.contains(event.target)) latest.current.close(false);
    };
    pane.ownerDocument.addEventListener('pointerdown', outside, true);
    const focus = requestAnimationFrame(() => view.focus());
    return () => {
      cancelAnimationFrame(focus);
      clearTimeout(timer);
      pane.ownerDocument.removeEventListener('pointerdown', outside, true);
      editor.current = null;
      view.destroy();
    };
  }, [pane, text]);

  useLayoutEffect(() => {
    const host = shell.current!, anchor = stale ? null : findCodeBodyAnchor(pane, blockFrom);
    anchor?.dispatchEvent(new Event(revealCodeEvent));
    const canvas = anchor?.querySelector<HTMLElement>('pre');
    anchor?.setAttribute('data-code-body-editing', '');
    const update = () => {
      const bounds = pane.getBoundingClientRect();
      let rect = anchor?.getBoundingClientRect();
      // Rejected or stale text must stay reachable even after scrolling its
      // anchor away. Ordinary edits do not cover unrelated preview content.
      if (recovering && rect && (rect.bottom < bounds.top + 24 || rect.top > bounds.bottom - 24)) rect = undefined;
      const left = Math.max(bounds.left, rect?.left ?? bounds.left + 8, 0);
      const right = Math.min(bounds.right, rect?.right ?? bounds.right - 8, innerWidth);
      const top = Math.max(bounds.top, rect?.top ?? bounds.top + 8, 0);
      const bottom = Math.min(bounds.bottom, rect ? rect.bottom + 10 : top + 180, innerHeight);
      const visible = right - left >= 40 && bottom - top >= 24;
      host.style.visibility = visible ? 'visible' : 'hidden';
      Object.assign(host.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(0, right - left)}px`,
        height: `${Math.max(0, bottom - top)}px` });
      if (canvas) host.style.fontSize = getComputedStyle(canvas).fontSize;
      editor.current?.requestMeasure();
    };
    const release = autoUpdate(anchor ?? pane, pane, update);
    return () => { release(); anchor?.removeAttribute('data-code-body-editing'); };
  }, [pane, blockFrom, renderedVersion, stale, recovering]);

  return createPortal(<div ref={shell} className="cherry-previewer-codeBlock-content-handler__input preview-code-body-input"
    aria-label="代码块原位编辑" role="group" data-conflict={stale || undefined}>
    <div ref={inputHost} className="preview-code-body-cm" />
    {error && <p role="alert" className="preview-code-body-error">{error}</p>}
  </div>, pane.ownerDocument.body);
}
