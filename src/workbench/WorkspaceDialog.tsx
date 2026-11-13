import { VectorText } from '../ui/VectorText';
import { useEffect, useRef, type ReactNode } from 'react';
import { keepDialogFocus } from '../lifecycle/dialogFocus';

export function WorkspaceDialog({ title, description, close, children }: { title: string; description?: string; close(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement, node = ref.current;
    node?.showModal(); node?.querySelector<HTMLElement>('[data-autofocus],input,button')?.focus();
    return () => { if (node?.open) node.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); else document.querySelector<HTMLElement>('[data-file-trigger]')?.focus(); };
  }, []);
  return <dialog ref={ref} className="dialog workspace-dialog" aria-label={title} onKeyDown={keepDialogFocus} onCancel={event => { event.preventDefault(); close(); }}><h2><VectorText>{title}</VectorText></h2>{description && <p>{description}</p>}{children}</dialog>;
}
