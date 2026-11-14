import { VectorBox } from '../ui/VectorBox';
import { VectorButton } from '../ui/VectorButton';
import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import { runCommand, type CommandContext, type WorkbenchCommand } from './commands';

export type MenuEntry = WorkbenchCommand | { label: string; children: WorkbenchCommand[] } | 'separator';
export function CommandMenu({
  entries,
  context,
  close,
  labelledBy,
}: {
  entries: MenuEntry[];
  context: CommandContext;
  close(restore?: boolean): void;
  labelledBy: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [submenu, setSubmenu] = useState<number | null>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !ref.current?.contains(event.target) &&
        !event.target.closest('[data-file-trigger]')
      )
        close(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [close]);
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const target = event.target as HTMLElement,
      menu = target.closest('[role="menu"]');
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll<HTMLElement>(':scope > [role="menuitem"]'));
    const index = items.indexOf(target);
    if (event.key === 'Tab') {
      event.preventDefault();
      const next = items[(Math.max(index, 0) + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      next?.focus();
      return;
    }
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      if (submenu !== null) {
        const parent = ref.current?.querySelector<HTMLElement>(`[data-submenu="${submenu}"]`);
        setSubmenu(null);
        parent?.focus();
      } else close();
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
    if (event.key === 'ArrowRight' && target.dataset.submenu) {
      event.preventDefault();
      setSubmenu(Number(target.dataset.submenu));
      requestAnimationFrame(() =>
        ref.current?.querySelector<HTMLElement>('.command-submenu > [role="menuitem"]')?.focus(),
      );
    }
  };
  const command = (item: WorkbenchCommand) => {
    const allowed = item.canExecute(context);
    return (
      <VectorButton
        key={item.id}
        type="button"
        role="menuitem"
        aria-label={item.label}
        aria-disabled={allowed !== true}
        title={allowed === true ? item.label : allowed}
        onClick={() => {
          if (allowed === true) {
            close();
            runCommand(item, context);
          }
        }}
      >
        <span>
          {item.label}
          {allowed !== true && <small>{allowed}</small>}
        </span>
        {item.shortcut && <kbd>{item.shortcut}</kbd>}
      </VectorButton>
    );
  };
  return (
    <VectorBox copy as="div" ref={ref} className="command-menu" role="menu" aria-labelledby={labelledBy} onKeyDown={key}>
      {entries.map((entry, index) =>
        entry === 'separator' ? (
          <VectorBox key={index} role="separator" />
        ) : 'children' in entry ? (
          <Fragment key={entry.label}>
            <VectorButton
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={submenu === index}
              aria-controls={`${labelledBy}-submenu-${index}`}
              data-submenu={index}
              onClick={() => {
                const next = submenu === index ? null : index;
                setSubmenu(next);
                if (next !== null)
                  requestAnimationFrame(() =>
                    ref.current?.querySelector<HTMLElement>('.command-submenu > [role="menuitem"]')?.focus(),
                  );
              }}
            >
              {entry.label}
              <ChevronRight size={15} />
            </VectorButton>
            {submenu === index && (
              <VectorBox copy
                as="div"
                id={`${labelledBy}-submenu-${index}`}
                className="command-submenu"
                role="menu"
                aria-label={entry.label}
              >
                {entry.children.map(command)}
              </VectorBox>
            )}
          </Fragment>
        ) : (
          command(entry)
        ),
      )}
    </VectorBox>
  );
}
