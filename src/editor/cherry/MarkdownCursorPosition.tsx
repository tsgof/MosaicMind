import { useLayoutEffect, useState, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import { VectorCopy } from '../../ui/VectorCopy';
import { selectionChangedEvent } from './markdownSelectionTarget';

export function MarkdownCursorPosition({ source, view }: {
  source: RefObject<HTMLElement | null>;
  view: RefObject<EditorView | null>;
}) {
  const [label, setLabel] = useState('');
  useLayoutEffect(() => {
    const host = source.current;
    if (!host) return;
    const win = host.ownerDocument.defaultView!;
    let previous = '';
    const read = () => {
      const editor = view.current;
      if (!editor || !host.contains(editor.dom)) return;
      const { doc, selection } = editor.state;
      const head = selection.main.head;
      const line = doc.lineAt(head);
      const label = `行 ${line.number} · 列 ${head - line.from + 1}`;
      if (label !== previous) { previous = label; setLabel(label); }
    };
    host.addEventListener(selectionChangedEvent, read);
    // The controller creates or resumes the editor in its parent layout effect.
    read();
    const frame = win.requestAnimationFrame(read);
    return () => {
      host.removeEventListener(selectionChangedEvent, read);
      win.cancelAnimationFrame(frame);
    };
  }, [source, view]);
  return label ? <VectorCopy as="span" className="markdown-cursor-position"
    title="主光标的源码位置，从 1 开始。列按 UTF-16 位置计，不受自动换行或制表符宽度影响。">{label}</VectorCopy> : null;
}
