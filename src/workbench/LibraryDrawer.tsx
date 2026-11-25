import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { keepDialogFocus } from '../lifecycle/dialogFocus';

export function LibraryDrawer({
  narrow,
  visible,
  close,
  blocked,
  children,
}: {
  narrow: boolean;
  visible: boolean;
  close(): void;
  blocked(): boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const composing = useRef(false);
  const backdropDown = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (narrow && visible) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-library-close]')?.focus();
    }
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [narrow, visible]);

  const dismiss = () => {
    if (!composing.current && !blocked()) close();
  };
  return (
    <dialog
      ref={ref}
      className="library-drawer"
      data-narrow={narrow}
      style={narrow ? undefined : { display: 'contents' }}
      role={narrow ? undefined : 'presentation'}
      aria-label={narrow ? '文档库' : undefined}
      aria-modal={narrow && visible ? true : undefined}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
      }}
      onKeyDown={(event) => {
        if (!event.currentTarget.open || (event.target as HTMLElement).closest('dialog') !== event.currentTarget)
          return;
        if (event.key === 'Escape' && (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current))
          event.preventDefault();
        if (
          !composing.current &&
          !event.nativeEvent.isComposing &&
          event.keyCode !== 229 &&
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          !event.shiftKey &&
          event.key.toLowerCase() === 'k'
        ) {
          event.preventDefault();
          event.currentTarget.querySelector<HTMLInputElement>('.search-field input')?.focus();
        }
        if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) keepDialogFocus(event);
        if ((event.ctrlKey || event.metaKey) && event.code === 'KeyM') event.stopPropagation();
      }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        dismiss();
      }}
      onPointerDown={(event) => {
        backdropDown.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (backdropDown.current && event.target === event.currentTarget) dismiss();
        backdropDown.current = false;
      }}
    >
      {children}
    </dialog>
  );
}
