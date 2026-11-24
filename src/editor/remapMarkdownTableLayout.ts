import type { TableMoveAction } from './markdownTableMove';
import type { TableEdit } from './markdownTables';
import { tableMergeRangeSchema, type TableMergeRange } from '../services/markdownTableLayout';

export class TableLayoutOverlap extends Error {
  constructor() { super('此操作会切断合并范围或覆盖其中的数据，请先拆分涉及的合并格。'); }
}
export type LayoutTransform = (ranges: TableMergeRange[]) => TableMergeRange[];

export function remapTableRange(range: TableMergeRange, axis: 'row' | 'column', map: (index: number) => number | undefined) {
  const first = axis === 'row' ? 'top' : 'left', last = axis === 'row' ? 'bottom' : 'right';
  const mapped = Array.from({ length: range[last] - range[first] + 1 }, (_, index) => map(range[first] + index));
  const start = mapped[0];
  // Enforce order as well as contiguity: the upper-left anchor must keep its meaning.
  if (start === undefined || mapped.some((index, delta) => index !== start + delta)) throw new TableLayoutOverlap();
  return tableMergeRangeSchema.parse({ ...range, [first]: start, [last]: start + mapped.length - 1 });
}

export const moveTableLayout = (action: TableMoveAction): LayoutTransform => ranges => ranges.map(range =>
  remapTableRange(range, action.kind === 'move_row' ? 'row' : 'column', index => {
    const { from, to } = action;
    if (index === from) return to;
    if (from < to && index > from && index <= to) return index - 1;
    if (from > to && index >= to && index < from) return index + 1;
    return index;
  }));

export function editTableLayout(action: TableEdit, sortOrder?: readonly number[]): LayoutTransform {
  return ranges => ranges.map(range => {
    switch (action.kind) {
      case 'sort_rows': return remapTableRange(range, 'row', index => sortOrder?.indexOf(index));
      case 'insert_row': case 'insert_column': {
        const index = 'row' in action ? action.row : action.column;
        return remapTableRange(range, 'row' in action ? 'row' : 'column', old => old >= index ? old + 1 : old);
      }
      case 'delete_row': case 'delete_column': {
        const index = 'row' in action ? action.row : action.column;
        return remapTableRange(range, 'row' in action ? 'row' : 'column', old => old === index ? undefined : old > index ? old - 1 : old);
      }
      case 'paste_cells': {
        const lastRow = action.row + action.cells.length - 1, lastColumn = action.column + action.cells[0]!.length - 1;
        if (action.row <= range.bottom && lastRow >= range.top && action.column <= range.right && lastColumn >= range.left) throw new TableLayoutOverlap();
        return range;
      }
      case 'set_cell':
        if (action.row >= range.top && action.row <= range.bottom && action.column >= range.left && action.column <= range.right &&
            (action.row !== range.top || action.column !== range.left)) throw new TableLayoutOverlap();
        return range;
      case 'set_alignment': return range;
      case 'delete_table': throw new TableLayoutOverlap();
    }
  });
}
