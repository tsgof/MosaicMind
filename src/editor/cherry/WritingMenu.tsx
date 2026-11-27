import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react';
import { useId, useLayoutEffect, useRef, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { VectorButton } from '../../ui/VectorButton';

export function WritingMenu({ label, icon: Icon, iconOnly = false, open, toggle, close, back, maxHeight = 360, children }: {
  label: string; icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>; iconOnly?: boolean; open: boolean; toggle(): boolean; close(): void; back?: (() => void) | undefined; maxHeight?: number | undefined; children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { refs, floatingStyles } = useFloating({ open, strategy: 'fixed', placement: 'bottom-start',
    whileElementsMounted: autoUpdate, middleware: [offset(4), flip(), shift({ padding: 8 }),
      size({ padding: 8, apply: ({ availableHeight, elements }) => {
        elements.floating.style.maxHeight = `${Math.max(0, Math.min(maxHeight, availableHeight))}px`;
      } })],
  });
  useLayoutEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, close]);
  const buttons = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
  return <div className={iconOnly ? 'markdown-writing-menu writing-icon-action' : 'markdown-writing-menu'} onKeyDown={event => {
    if (!open || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      if (back) back(); else { close(); trigger.current?.focus(); }
    } else if (event.key === 'ArrowDown' && event.target instanceof HTMLInputElement && event.target.type === 'search') {
      const result = panel.current?.querySelector<HTMLButtonElement>('.writing-diagram-template');
      if (result) { event.preventDefault(); event.stopPropagation(); result.focus(); }
    } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) && !(event.target instanceof HTMLInputElement)) {
      const items = buttons(), index = items.indexOf(event.target as HTMLButtonElement);
      if (!items.length) return;
      event.preventDefault(); event.stopPropagation();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
        event.key === 'ArrowDown' ? (index + 1) % items.length : index <= 0 ? items.length - 1 : index - 1;
      items[next]?.focus();
    }
  }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <VectorButton type="button" data-writing-trigger={label} data-markdown-insert-trigger={label === '插入' || undefined} ref={node => { trigger.current = node; refs.setReference(node); }}
      aria-expanded={open} aria-label={iconOnly ? label : undefined} aria-controls={open ? id : undefined} onMouseDown={event => event.preventDefault()}
      onClick={event => { if (toggle()) event.currentTarget.focus({ preventScroll: true }); }}>
      <Icon size={15} aria-hidden="true" />{!iconOnly && <>{label}<ChevronDown className="writing-chevron" size={12} aria-hidden="true" /></>}
    </VectorButton>
    {iconOnly && !open && <span className="writing-icon-hint" aria-hidden="true">{label}</span>}
    {open && <div id={id} className="markdown-writing-options" role="group" aria-label={`${label}选项`} style={floatingStyles}
      ref={node => { panel.current = node; refs.setFloating(node); }}>{children}</div>}
  </div>;
}
