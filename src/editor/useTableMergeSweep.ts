import { useRef, type PointerEvent } from 'react';
import { tableCellPoint, type CellPoint } from './previewTableCoordinates';

export function useTableMergeSweep(enabled: boolean, selectRange: (start: CellPoint, end: CellPoint) => void) {
  const start = useRef<{ id: number; cell: HTMLTableCellElement } | null>(null);
  const target = (event: PointerEvent<HTMLTableElement>) => {
    const cell = event.target instanceof Element && event.target.closest<HTMLTableCellElement>('td, th');
    return cell && cell.closest('table') === event.currentTarget ? cell : null;
  };
  return {
    onPointerDown(event: PointerEvent<HTMLTableElement>) {
      start.current = null;
      if (!enabled || event.button !== 0 || event.pointerType !== 'mouse' || event.shiftKey ||
          event.target instanceof Element && event.target.closest('a,button,input,select,textarea')) return;
      const cell = target(event);
      if (!cell) return;
      start.current = { id: event.pointerId, cell };
      event.preventDefault(); // Selection mode only: leave ordinary text selection alone outside the menu.
    },
    onPointerMove(event: PointerEvent<HTMLTableElement>) {
      if (!enabled || start.current?.id !== event.pointerId || event.buttons !== 1) {
        start.current = null;
        return;
      }
      const end = target(event), first = start.current.cell;
      if (end && end !== first) selectRange(tableCellPoint(first), tableCellPoint(end));
    },
    onPointerUp() { start.current = null; },
    onPointerLeave() { start.current = null; },
    onPointerCancel() { start.current = null; },
  };
}
