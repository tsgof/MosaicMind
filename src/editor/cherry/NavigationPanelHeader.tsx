import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import './markdownOutline.css';

/** Directory and bookmarks share the same title row and collapse control. */
export function NavigationPanelHeader({ title, controlLabel, open, embedded, toggle }: {
  title: string;
  controlLabel: string;
  open: boolean;
  embedded: boolean;
  toggle(): void;
}) {
  const control = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open && embedded) control.current?.focus({ preventScroll: true }); }, [open, embedded]);
  return <VectorCopy as="div" className="markdown-outline-header">
    {open && <VectorCopy as="span">{title}</VectorCopy>}
    <VectorButton ref={control} type="button" aria-label={controlLabel} title={controlLabel} aria-expanded={open}
      onMouseDown={event => event.preventDefault()} onClick={toggle}>
      {open !== embedded ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
    </VectorButton>
  </VectorCopy>;
}
