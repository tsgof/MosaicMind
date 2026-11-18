import { z } from 'zod';
import type { MarkdownTable } from './markdownTables';

export const tableSortActionSchema = z.strictObject({
  kind: z.literal('sort_rows'), column: z.number().int().nonnegative().max(31),
  direction: z.enum(['asc', 'desc']), by: z.enum(['text', 'number']),
});
export type TableSortAction = z.infer<typeof tableSortActionSchema>;

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
const lexical = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function decimal(value: string) {
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))$/u.exec(value);
  if (!match) throw new Error('数字排序只接受十进制数字和空白单元格；含文字、单位或 Markdown 格式时请用文本排序。');
  const integer = (match[2] ?? '').replace(/^0+/u, ''), fraction = (match[3] ?? match[4] ?? '').replace(/0+$/u, '');
  return { sign: integer || fraction ? (match[1] === '-' ? -1 : 1) : 0, integer, fraction };
}
function compareDecimal(a: ReturnType<typeof decimal>, b: ReturnType<typeof decimal>) {
  if (a.sign !== b.sign) return a.sign - b.sign;
  return a.sign * (a.integer.length - b.integer.length || lexical(a.integer, b.integer) || lexical(a.fraction, b.fraction));
}

/** Returns the sorted table and its original row indices (header stays at 0). */
export function sortMarkdownTable(table: MarkdownTable, input: TableSortAction): { order: number[]; table: MarkdownTable } {
  const { column, direction, by } = tableSortActionSchema.parse(input);
  if (column >= table.align.length || table.rows.length < 3) throw new Error('请选择有效列，且至少需要两条数据行。');
  const entries = table.rows.slice(1).map((row, i) => {
    const text = (row[column] ?? '').trim();
    return { text, number: text && by === 'number' ? decimal(text) : null, row: i + 1 };
  });
  entries.sort((a, b) => {
    if (!a.text || !b.text) return Number(!a.text) - Number(!b.text) || a.row - b.row;
    const cmp = a.number && b.number ? compareDecimal(a.number, b.number) : collator.compare(a.text, b.text);
    return cmp * (direction === 'asc' ? 1 : -1) || a.row - b.row;
  });
  const order = [0, ...entries.map(entry => entry.row)];
  return { order, table: { ...table, rows: order.map(i => table.rows[i]!) } };
}
