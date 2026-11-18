import { z } from 'zod';
import type { MarkdownTable } from './markdownTables';

export const TABLE_GRID_LIMITS = { rows: 100, columns: 32, area: 2000, text: 262144, cell: 8192 } as const;
export const tableCellValueSchema = z.string().max(TABLE_GRID_LIMITS.cell).refine(value => !/[\r\n\0]/u.test(value));
const rectangular = z.array(z.array(tableCellValueSchema).min(1).max(TABLE_GRID_LIMITS.columns)).min(1).max(TABLE_GRID_LIMITS.rows)
  .refine(cells => {
    const width = cells[0]?.length ?? 0, area = cells.length * width;
    return area >= 2 && area <= TABLE_GRID_LIMITS.area && cells.every(row => row.length === width) &&
      cells.reduce((size, row) => size + row.reduce((n, value) => n + value.length, 0), 0) <= TABLE_GRID_LIMITS.text;
  });
export const tablePasteActionSchema = z.strictObject({ kind: z.literal('paste_cells'),
  row: z.number().int().nonnegative().max(TABLE_GRID_LIMITS.rows - 1),
  column: z.number().int().nonnegative().max(TABLE_GRID_LIMITS.columns - 1), cells: rectangular });
export type TablePasteAction = z.infer<typeof tablePasteActionSchema>;

export function pasteMarkdownTableCells(table: MarkdownTable, input: TablePasteAction): MarkdownTable {
  const parsed = tablePasteActionSchema.safeParse(input);
  if (!parsed.success) throw new Error('粘贴需要至少两格的有效矩形；单元格不能换行，且不得超过表格容量。');
  const { row, column, cells } = parsed.data;
  if (row + cells.length > table.rows.length || column + cells[0]!.length > table.align.length)
    throw new Error('粘贴范围超出表格。请先增加行列或缩小复制范围；没有修改任何单元格。');
  let changed = false;
  const rows = table.rows.map((previous, index) => {
    const incoming = cells[index - row];
    if (!incoming || incoming.every((value, c) => value === previous[column + c])) return previous;
    changed = true;
    const next = [...previous];
    next.splice(column, incoming.length, ...incoming);
    return next;
  });
  return changed ? { ...table, rows } : table;
}
