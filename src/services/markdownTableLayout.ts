import type { Content, Html, Root, Table } from 'mdast';
import { z } from 'zod';
import { tableSourceRows } from '../domain/markdownTableCells';
import { visualTableSourceLimit } from '../domain/markdownNestedTables';
import { framedHash } from './historyHash';

const marker = '<!-- mosaicmind:table-layout ';
const maxRows = 100, maxColumns = 32;
export const tableMergeRangeSchema = z.strictObject({
  top: z.number().int().min(0).max(maxRows - 1), bottom: z.number().int().min(0).max(maxRows - 1),
  left: z.number().int().min(0).max(maxColumns - 1), right: z.number().int().min(0).max(maxColumns - 1),
});
export type TableMergeRange = z.infer<typeof tableMergeRangeSchema>;
const markerSchema = z.strictObject({ version: z.literal(1), hash: z.string().regex(/^[a-f0-9]{64}$/u), ranges: z.array(tableMergeRangeSchema).min(1).max(1000) });

export type LayoutTable = { table: Table; marker?: Html; ranges?: TableMergeRange[] };
export type LayoutCell = { row: number; column: number; value: string };
export const containsCell = (range: TableMergeRange, row: number, column: number) =>
  row >= range.top && row <= range.bottom && column >= range.left && column <= range.right;
const overlaps = (a: TableMergeRange, b: TableMergeRange) =>
  a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

export function validateTableLayout(source: string, table: Table, ranges: readonly TableMergeRange[]) {
  const rows = tableSourceRows(source, table), columns = table.align?.length ?? rows[0]?.length ?? 0;
  if (!columns || columns > maxColumns || rows.length > maxRows || rows.length * columns > 2000 || rows.some(row => row.length > columns))
    throw new Error('表格大小或列数不支持合并。');
  for (const [index, range] of ranges.entries()) {
    tableMergeRangeSchema.parse(range);
    const { top, left, bottom, right } = range;
    if (top > bottom || left > right || (top === bottom && left === right) || (top === 0 && bottom > 0) ||
        bottom >= rows.length || right >= columns || ranges.slice(0, index).some(other => overlaps(range, other))) {
      throw new Error('合并范围重叠、越界，或跨越了表头和表体。');
    }
  }
  return rows;
}

function layoutHash(source: string, table: Table) {
  return framedHash('mosaicmind.gfm-table-layout.v1', source.slice(table.position!.start.offset, table.position!.end.offset).replace(/\r\n/g, '\n'));
}

export function formatTableLayout(source: string, table: Table, ranges: readonly TableMergeRange[]) {
  return `${marker}${JSON.stringify(markerSchema.parse({ version: 1, hash: layoutHash(source, table), ranges }))} -->`;
}

function parseLayoutMarker(comment: Html) {
  if (comment.value.length > 65536 || !comment.value.startsWith(marker) || !comment.value.endsWith(' -->')) return;
  try { return markerSchema.parse(JSON.parse(comment.value.slice(marker.length, -4))); }
  catch { return undefined; }
}

export function recoverableTableRanges(source: string, table: Table, comment: Html) {
  const spec = parseLayoutMarker(comment);
  if (!spec) throw new Error('旧布局标记无法识别；可移除标记后重新合并。');
  const rows = validateTableLayout(source, table, spec.ranges);
  return { rows, ranges: spec.ranges };
}

function markerRanges(source: string, table: Table, comment: Html) {
  if (source.length > visualTableSourceLimit) return;
  try {
    const spec = parseLayoutMarker(comment);
    if (!spec || spec.hash !== layoutHash(source, table)) return;
    validateTableLayout(source, table, spec.ranges);
    return spec.ranges;
  } catch { return undefined; }
}

export function listLayoutTables(root: Root, source: string) {
  const tables: LayoutTable[] = [];
  function visit(children: readonly Content[]) {
    children.forEach((table, index) => {
      if (table.type === 'blockquote' || table.type === 'footnoteDefinition') return visit(table.children);
      if (table.type !== 'table' || table.position?.start.offset === undefined || table.position.end.offset === undefined) return;
      const comment = children[index + 1];
      if (comment?.type === 'html' && comment.position && comment.value.startsWith(marker) &&
          comment.position.start.line === table.position.end.line + 1 && comment.position.start.line === comment.position.end.line &&
          source.slice(comment.position.start.offset, comment.position.end.offset) === comment.value) {
        const ranges = markerRanges(source, table, comment);
        tables.push(ranges ? { table, marker: comment, ranges } : { table, marker: comment });
      } else tables.push({ table });
    });
  }
  visit(root.children);
  return tables;
}
