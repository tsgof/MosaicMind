import { VectorCopy } from '../ui/VectorCopy';
import { VectorDialog } from '../ui/VectorDialog';
import { VectorText } from '../ui/VectorText';
import { useEffect, useRef, type ReactNode } from 'react';
import { keepDialogFocus } from '../lifecycle/dialogFocus';

export function WorkspaceDialog({
  title,
  description,
  className = '',
  close,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  close(): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement,
      node = ref.current;
    node?.showModal();
    (node?.querySelector<HTMLElement>('[data-autofocus]') ?? node?.querySelector<HTMLElement>('input,button'))?.focus();
    return () => {
      if (node?.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      else document.querySelector<HTMLElement>('[data-file-trigger]')?.focus();
    };
  }, []);
  return (
    <VectorDialog
      ref={ref}
      className={`dialog workspace-dialog ${className}`}
      aria-label={title}
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <VectorCopy as="h2">
        <VectorText>{title}</VectorText>
      </VectorCopy>
      {description && <VectorCopy as="p">{description}</VectorCopy>}
      {children}
    </VectorDialog>
  );
}
