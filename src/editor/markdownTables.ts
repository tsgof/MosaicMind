import { z } from 'zod';
import type { Table } from 'mdast';
import { moveMarkdownTableSource, type TableMoveAction } from './markdownTableMove';
import { pasteMarkdownTableCells, tableCellValueSchema, type TablePasteAction } from './markdownTablePaste';
import { sortMarkdownTable, type TableSortAction } from './markdownTableSort';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { sourceBoundary, validateSourcePatches, type SourcePatch } from '../application/markdownPatch';

const index = z.number().int().nonnegative().max(200);
const alignment = z.enum(['default', 'left', 'center', 'right']);
export const tableActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('set_cell'), row: index, column: index, value: tableCellValueSchema }),
  z.strictObject({ kind: z.literal('insert_row'), row: index }),
  z.strictObject({ kind: z.literal('delete_row'), row: index }),
  z.strictObject({ kind: z.literal('insert_column'), column: index }),
  z.strictObject({ kind: z.literal('delete_column'), column: index }),
  z.strictObject({ kind: z.literal('set_alignment'), column: index, align: alignment }),
  z.strictObject({ kind: z.literal('delete_table') }),
]);
export type TableAction = z.infer<typeof tableActionSchema>;
export type TableEdit = TableAction | TableSortAction | TablePasteAction;
export interface MarkdownTable {
  from: number; to: number; line: number; expected: string; indent: string;
  rows: string[][]; align: z.infer<typeof alignment>[];
}
export const tablePlanSchema = z.strictObject({
  source: z.string().max(262144), tableFrom: z.number().int().nonnegative(),
  actions: z.array(tableActionSchema).min(1).max(512),
});

function fail(): never { throw new Error('表格不可编辑：仅支持顶层 GFM 表格，最多 100 行、32 列、2000 单元格；请检查原文快照及行列边界。'); }
function bounded(table: Pick<MarkdownTable, 'rows' | 'align'>) {
  const columns = table.align.length;
  if (!columns || columns > 32 || !table.rows.length || table.rows.length > 100 || table.rows.length * columns > 2000 || table.rows.some(row => row.length > columns)) fail();
}

/** Derive exact ranges with the production GFM parser; never stringify the AST.
 * Nested/list/quote/directive tables stay available in source, outside this UI. */
function readMarkdownTables(source: string): { table: MarkdownTable; node: Table }[] {
  if (source.length > 262144) throw new Error('可视表格当前支持不超过 262144 个 UTF-16 单元的文档；较大文档请使用源码编辑。');
  return analyzeMarkdown(source, 'references').ast.children.flatMap(node => {
    if (node.type !== 'table' || !node.position) return [];
    const from = node.position.start.offset!, to = node.position.end.offset!;
    const lineStart = source.lastIndexOf('\n', from - 1) + 1;
    const indent = source.slice(lineStart, from).replace(/^\ufeff/u, '');
    if (!/^ {0,3}$/u.test(indent)) return [];
    const rows = node.children.map(row => row.children.map(cell => {
      let start = cell.position!.start.offset!, end = cell.position!.end.offset!;
      // mdast cell ranges include the leading delimiter and, for the last
      // cell, the optional trailing delimiter. Escaped pipes stay in content.
      if (source[start] === '|') start++;
      while (end > start && (source[end - 1] === ' ' || source[end - 1] === '\t')) end--;
      let slash = end - 2;
      while (slash >= start && source[slash] === '\\') slash--;
      if (source[end - 1] === '|' && (end - 2 - slash) % 2 === 0) end--;
      return source.slice(start, end).trim();
    }));
    return [{ node, table: { from, to, line: node.position.start.line, expected: source.slice(from, to), indent,
      rows, align: (node.align ?? rows[0]!.map(() => null)).map(value => value ?? 'default') } }];
  });
}

export function queryMarkdownTables(source: string): MarkdownTable[] {
  return readMarkdownTables(source).map(({ table }) => table);
}

export function planMarkdownTableMove({ source, tableFrom, action }: { source: string; tableFrom: number; action: TableMoveAction }): SourcePatch[] {
  const eol = tableSourceEol(source, tableFrom);
  const target = readMarkdownTables(source).find(({ table }) => table.from === tableFrom);
  if (!target) fail();
  const { table, node } = target;
  bounded(table);
  const moved = moveMarkdownTableSource(table, node, eol, action);
  if (!moved || moved.source === table.expected) return [];
  const verified = queryMarkdownTables(moved.source)[0];
  if (!verified || verified.from !== 0 || verified.to !== moved.source.length ||
    JSON.stringify(verified.rows) !== JSON.stringify(moved.rows) || JSON.stringify(verified.align) !== JSON.stringify(moved.align))
    throw new Error('移动会改变表格的 Markdown 解析结果；请先在源码中规范行的首尾分隔符。');
  const patches = [{ from: table.from, to: table.to, expected: table.expected, insert: moved.source }];
  validateSourcePatches(source, patches);
  return patches;
}

function tableSourceEol(source: string, tableFrom: number) {
  if (!sourceBoundary(source, tableFrom) || /\r(?!\n)/u.test(source) || /\r\n/u.test(source) && /(?<!\r)\n/u.test(source)) fail();
  return source.includes('\r\n') ? '\r\n' : '\n';
}

export function editableTable(table: MarkdownTable) {
  bounded(table);
  return { ...table, rows: table.rows.map(row => Array.from({ length: table.align.length }, (_, i) => row[i] ?? '')), align: [...table.align] };
}

/** Values are inline Markdown snippets. Only unescaped pipes are escaped, even
 * in code spans, as required by GFM. Existing escapes and inline syntax survive. */
function cellSource(value: string) {
  return value.replace(/(\\*)\|/gu, (match: string, slashes: string) => slashes.length % 2 ? match : `${slashes}\\|`).trim();
}
export function changeMarkdownTable(table: MarkdownTable, action: TableAction): MarkdownTable | null {
  tableActionSchema.parse(action);
  const next = editableTable(table), columns = next.align.length;
  if (action.kind === 'delete_table') return null;
  if ('row' in action && (action.row >= next.rows.length + (action.kind === 'insert_row' ? 1 : 0) || action.kind !== 'set_cell' && action.row === 0)) fail();
  if ('column' in action && action.column >= columns + (action.kind === 'insert_column' ? 1 : 0)) fail();
  if (action.kind === 'set_cell') next.rows[action.row]![action.column] = action.value;
  if (action.kind === 'insert_row') next.rows.splice(action.row, 0, Array.from({ length: columns }, () => ''));
  if (action.kind === 'delete_row') next.rows.splice(action.row, 1);
  if (action.kind === 'insert_column') { next.align.splice(action.column, 0, 'default'); next.rows.forEach(row => row.splice(action.column, 0, '')); }
  if (action.kind === 'delete_column') { if (columns === 1) fail(); next.align.splice(action.column, 1); next.rows.forEach(row => row.splice(action.column, 1)); }
  if (action.kind === 'set_alignment') next.align[action.column] = action.align;
  bounded(next);
  return next;
}

export function renderMarkdownTable(table: MarkdownTable, eol: string) {
  bounded(table);
  const row = (cells: string[]) => `| ${cells.map(cellSource).join(' | ')} |`;
  const lines = table.rows.map(row);
  const delimiters = { default: '---', left: ':---', center: ':---:', right: '---:' };
  lines.splice(1, 0, row(table.align.map(value => delimiters[value])));
  return lines.join(eol + table.indent);
}

/** One bounded table replacement, in original UTF-16 coordinates. The rest of
 * the document, including BOM, unknown syntax and EOLs, remains byte exact. */
export function planMarkdownTable(input: z.infer<typeof tablePlanSchema>): SourcePatch[] {
  return planMarkdownTableEdits(tablePlanSchema.parse(input));
}

export function planMarkdownTableEdits({ source, tableFrom, actions }: { source: string; tableFrom: number; actions: readonly TableEdit[] }): SourcePatch[] {
  if (!actions.length || actions.length > 512) fail();
  const eol = tableSourceEol(source, tableFrom);
  const original = queryMarkdownTables(source).find(table => table.from === tableFrom);
  if (!original) fail();
  const initial = editableTable(original);
  let table: MarkdownTable | null = initial;
  // Sort-only batches move original physical lines, including their indentation,
  // escapes, optional delimiters and per-row whitespace. Mixed edits retain the
  // existing visual-table serializer for cells/structure explicitly modified.
  let lineOrder = actions.every(action => action.kind === 'sort_rows') ? table.rows.map((_, i) => i) : null;
  for (const action of actions) {
    if (!table) fail();
    if (action.kind === 'sort_rows') {
      const sorted = sortMarkdownTable(table, action);
      table = sorted.table;
      if (lineOrder) { const previous = lineOrder; lineOrder = sorted.order.map(i => previous[i]!); }
    } else table = action.kind === 'paste_cells' ? pasteMarkdownTableCells(table, action) : changeMarkdownTable(table, action);
  }
  if (table && actions.every(action => action.kind === 'paste_cells') && JSON.stringify(table.rows) === JSON.stringify(initial.rows)) return [];
  let insert = '';
  if (table && lineOrder) {
    if (lineOrder.every((position, index) => position === index)) return [];
    const raw = original.expected.split(eol);
    if (raw.length !== original.rows.length + 1) fail();
    insert = [raw[0], raw[1], ...lineOrder.slice(1).map(i => raw[i + 1])].join(eol);
  } else if (table) insert = renderMarkdownTable(table, eol);
  if (insert.length > 262144 || source.length - original.expected.length + insert.length > 262144) throw new Error('应用后的原文超过可视表格的262144 UTF-16容量，请缩小本批修改或使用源码编辑。');
  // Reparse to reject inline snippets that would break the table or its shape.
  if (table) {
    const verified = queryMarkdownTables(insert)[0];
    if (!verified || verified.from !== 0 || verified.to !== insert.length || verified.rows.length !== table.rows.length || verified.align.length !== table.align.length) fail();
    if (lineOrder && JSON.stringify(editableTable(verified).rows) !== JSON.stringify(table.rows)) fail();
  }
  const patches = [{ from: original.from, to: original.to, expected: original.expected, insert }];
  validateSourcePatches(source, patches);
  return patches;
}
