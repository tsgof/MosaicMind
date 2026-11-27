import type { CellSelection } from './previewTableCellEditing';
import { tableCellPoint } from './previewTableCoordinates';

export function cellNavigationTarget(cell: HTMLTableCellElement, direction: -1 | 1) {
  const table = cell.closest('table');
  const offset = table?.dataset.cellNavigation;
  if (!table || offset === undefined || !cell.isConnected) return;
  const point = tableCellPoint(cell);
  const row = table.rows[point.row];
  if (row?.cells[point.column] !== cell) return;
  const adjacentRow = table.rows[point.row + direction];
  const target = row.cells[point.column + direction] ??
    adjacentRow?.cells[direction === 1 ? 0 : adjacentRow.cells.length - 1];
  if (target && target.colSpan === 1 && target.rowSpan === 1) return { offset, cell: target, ...tableCellPoint(target) };
}

export function pointerCellSelection(cell: HTMLTableCellElement, x: number, y: number): CellSelection | undefined {
  const text = cell.firstChild;
  if (!text || text !== cell.lastChild || text.nodeType !== Node.TEXT_NODE) return;
  const doc = cell.ownerDocument;
  const at = doc.caretPositionFromPoint?.(x, y);
  if (at) return at.offsetNode === text ? { node: text, offset: at.offset } : undefined;
  const range = doc.caretRangeFromPoint?.(x, y);
  if (range?.startContainer === text) return { node: text, offset: range.startOffset };
}
