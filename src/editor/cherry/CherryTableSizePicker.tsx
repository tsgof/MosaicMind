import { autoUpdate, flip, shift, useFloating } from '@floating-ui/react';
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { tableSizeGridLimit } from '../markdownTableSize';
import { createCherryTableSizeGrid } from './cherryTableSizeGrid';
import './cherryTableSizeGrid.css';

type Props = { anchor: HTMLElement; select(row: number, col: number): void; dismiss(restoreFocus: boolean): void };
export function CherryTableSizePicker({ anchor, select, dismiss }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const actions = useRef({ select, dismiss });
  useLayoutEffect(() => {
    actions.current = { select, dismiss };
  }, [select, dismiss]);
  const { refs, floatingStyles, isPositioned } = useFloating({
    open: true,
    elements: { reference: anchor },
    strategy: 'fixed',
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [flip({ padding: 6 }), shift({ padding: 6 })],
  });
  useLayoutEffect(() => {
    const parent = host.current;
    if (!parent || !isPositioned) return;
    const doc = parent.ownerDocument;
    const { dom, cells, setActiveCell } = createCherryTableSizeGrid(doc, tableSizeGridLimit, tableSizeGridLimit);
    dom.setAttribute('role', 'grid');
    dom.setAttribute('aria-label', '表格尺寸');
    const status = doc.createElement('span');
    status.className = 'cherry-size-status';
    status.setAttribute('role', 'status');
    parent.append(dom, status);
    const events = new AbortController(),
      listeners = { signal: events.signal };
    const first = cells[0]![0]!;
    let cursor = first;
    const coords = (cell: HTMLTableCellElement) => [Number(cell.dataset.row), Number(cell.dataset.col)] as const;
    const update = (cell: HTMLTableCellElement) => {
      const [row, col] = coords(cell);
      setActiveCell(row, col);
      status.textContent = `${col} 列 × ${row} 数据行，另加表头`;
    };
    for (const line of cells)
      for (const cell of line) {
        const [row, col] = coords(cell);
        cell.tabIndex = cell === first ? 0 : -1;
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', `${col} 列 × ${row} 数据行`);
        cell.title = `${col} 列 × ${row} 数据行，另加表头`;
        cell.addEventListener('pointermove', () => update(cell), listeners);
        cell.addEventListener(
          'focus',
          () => {
            cursor.tabIndex = -1;
            cursor = cell;
            cursor.tabIndex = 0;
            update(cell);
          },
          listeners,
        );
        cell.addEventListener('click', () => actions.current.select(row, col), listeners);
      }
    dom.addEventListener(
      'keydown',
      (event) => {
        if (event.isComposing || event.keyCode === 229) return;
        let [row, col] = coords(cursor);
        switch (event.key) {
          case 'Escape':
            actions.current.dismiss(true);
            break;
          case 'Enter':
          case ' ':
            actions.current.select(row, col);
            break;
          case 'ArrowUp':
            row--;
            break;
          case 'ArrowDown':
            row++;
            break;
          case 'ArrowLeft':
            col--;
            break;
          case 'ArrowRight':
            col++;
            break;
          case 'Home':
            col = 1;
            break;
          case 'End':
            col = tableSizeGridLimit;
            break;
          default:
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (row >= 1 && row <= tableSizeGridLimit && col >= 1 && col <= tableSizeGridLimit && dom.isConnected)
          cells[row - 1]![col - 1]!.focus({ preventScroll: true });
      },
      listeners,
    );
    doc.addEventListener(
      'pointerdown',
      (event) => {
        if (!parent.contains(event.target as Node)) actions.current.dismiss(false);
      },
      listeners,
    );
    parent.addEventListener(
      'focusout',
      (event) => {
        if (event.relatedTarget && !parent.contains(event.relatedTarget as Node)) actions.current.dismiss(false);
      },
      listeners,
    );
    // Keep Cherry's unhighlighted opening for pointer users. Keyboard gains a
    // real focus target immediately; no 81-stop tab sequence.
    first.focus({ preventScroll: true });
    if (!first.matches(':focus-visible')) {
      setActiveCell(0, 0);
      status.textContent = '';
    }
    return () => {
      events.abort();
      dom.remove();
      status.remove();
    };
  }, [isPositioned]);
  return createPortal(
    <div
      className="cherry-table-size-layer"
      ref={(node) => {
        host.current = node;
        refs.setFloating(node);
      }}
      style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
    />,
    anchor.ownerDocument.body,
  );
}
