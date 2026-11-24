import type { TableMergeRange } from '../services/markdownTableLayout';

export type CellPoint = { row: number; column: number };
export function tableCellPoint(cell: HTMLTableCellElement): CellPoint {
  return { row: (cell.parentElement as HTMLTableRowElement).rowIndex, column: cell.dataset.tableColumn === undefined ? cell.cellIndex : Number(cell.dataset.tableColumn) };
}
export function selectionRange(a: CellPoint, b: CellPoint): TableMergeRange {
  return { top: Math.min(a.row, b.row), bottom: Math.max(a.row, b.row), left: Math.min(a.column, b.column), right: Math.max(a.column, b.column) };
}

export function visibleCellAt(table: HTMLTableElement, point: CellPoint) {
  if (point.row < 0 || point.column < 0) return;
  for (let row = point.row; row >= 0; row--) for (const cell of Array.from(table.rows[row]?.cells ?? [])) {
    const { column } = tableCellPoint(cell);
    if (point.row < row + cell.rowSpan && point.column >= column && point.column < column + cell.colSpan) return cell;
  }
}
