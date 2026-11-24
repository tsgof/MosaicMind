import { editTableLayout, moveTableLayout, type LayoutTransform } from './remapMarkdownTableLayout';
import { refreshTableLayout } from './refreshMarkdownTableLayout';
import { z } from 'zod';
import { findNestedMarkdownTable, visualTableSourceLimit } from '../domain/markdownNestedTables';
import type { Table } from 'mdast';
import { readCellSource, tableSourceRows } from '../domain/markdownTableCells';
import { moveMarkdownTableSource, type TableMoveAction } from './markdownTableMove';
import { pasteMarkdownTableCells, tableCellValueSchema, type TablePasteAction } from './markdownTablePaste';
import { sortMarkdownTable, type TableSortAction } from './markdownTableSort';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { tableBreakMarker, tableBreakOffsets } from '../services/markdownTableBreaks';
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
    const rows = tableSourceRows(source, node);
    return [{ node, table: { from, to, line: node.position.start.line, expected: source.slice(from, to), indent,
      rows, align: (node.align ?? rows[0]!.map(() => null)).map(value => value ?? 'default') } }];
  });
}

type CellLocation = { source: string; tableFrom: number; row: number; column: number; nested?: boolean };
function inlineCell({ source, tableFrom, row, column, nested }: CellLocation) {
  const node = nested ? readNestedTable(source, tableFrom) : readMarkdownTables(source).find(({ table }) => table.from === tableFrom)?.node;
  const cell = node?.children[row]?.children[column];
  if (!cell?.position) throw new Error('该格没有独立的原文范围，请使用可视表格面板。');
  const { start, value } = readCellSource(source, cell.position.start.offset!, cell.position.end.offset!);
  return { start, value, breaks: tableBreakOffsets(cell, start) };
}

export function readMarkdownTableCellInput(location: CellLocation): string {
  const { value, breaks } = inlineCell(location);
  let from = 0;
  const lines = breaks.map(at => {
    const line = value.slice(from, at);
    from = at + tableBreakMarker.length;
    return line;
  });
  return [...lines, value.slice(from)].join('\n');
}

export function planMarkdownTableCellInput(location: CellLocation, input: string): SourcePatch[] {
  const lines = input.split('\n');
  const value = lines.join(tableBreakMarker);
  if (!tableCellValueSchema.safeParse(value).success) throw new Error('换行编码后的单元格不得超过 8192 个字符，也不能包含无效字符。');
  const { source, tableFrom, row, column } = location;
  const patches = location.nested ? planNestedCell(location, value) : planMarkdownTableEdits({ source, tableFrom, actions: [{ kind: 'set_cell', row, column, value }] });
  if (lines.length > 1 && patches[0]) {
    const { from, to, insert } = patches[0];
    const result = inlineCell({ ...location, source: source.slice(0, from) + insert + source.slice(to) });
    const breaks = new Set(result.breaks);
    let offset = 0;
    // Verify every Enter still renders as a line break after GFM pipe escaping
    // and full-document parsing, not inside a code span or other literal syntax.
    lines.slice(0, -1).forEach((line, index) => {
      offset += escapeCellPipes(index ? line : line.trimStart()).length;
      if (!breaks.has(offset)) throw new Error('有换行位于代码、转义或其他不支持换行的 Markdown 语法内；已保留暂存。');
      offset += tableBreakMarker.length;
    });
  }
  return patches;
}

export function readNestedTable(source: string, tableFrom: number) {
  if (source.length > visualTableSourceLimit) throw new Error('文档超过可视表格容量，请使用源码编辑。');
  const table = findNestedMarkdownTable(analyzeMarkdown(source, 'references').ast, tableFrom);
  if (!table) throw new Error('找不到引用或脚注内的表格，请刷新预览后重试。');
  const rows = tableSourceRows(source, table);
  const align = (table.align ?? rows[0]!.map(() => null)).map(value => value ?? 'default');
  bounded({ rows, align });
  return table;
}

function planNestedCell(location: CellLocation, value: string): SourcePatch[] {
  const { source, tableFrom, row, column } = location;
  const original = readNestedTable(source, tableFrom);
  const { start: from, value: expected } = inlineCell(location);
  const to = from + expected.length, insert = escapeCellPipes(value.trim());
  if (insert === expected) return [];
  const patches = [{ from, to, expected, insert }];
  validateSourcePatches(source, patches);
  const next = source.slice(0, from) + insert + source.slice(to);
  const updated = readNestedTable(next, tableFrom);
  const rows = tableSourceRows(source, original);
  rows[row]![column] = insert;
  if (updated.position?.end.offset !== original.position!.end.offset! + insert.length - expected.length ||
      JSON.stringify(tableSourceRows(next, updated)) !== JSON.stringify(rows) ||
      JSON.stringify(updated.align) !== JSON.stringify(original.align)) {
    throw new Error('修改会改变引用或脚注表格的结构；已保留暂存。');
  }
  return refreshTableLayout(source, tableFrom, patches, editTableLayout({ kind: 'set_cell', row, column, value }));
}

export function queryMarkdownTables(source: string): MarkdownTable[] {
  return readMarkdownTables(source).map(({ table }) => table);
}

export function planMarkdownTableMove({ source, tableFrom, action, splitOverlaps }: { source: string; tableFrom: number; action: TableMoveAction; splitOverlaps?: boolean }): SourcePatch[] {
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
  return refreshTableLayout(source, tableFrom, patches, moveTableLayout(action), splitOverlaps);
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
function escapeCellPipes(value: string) {
  return value.replace(/(\\*)\|/gu, (match: string, slashes: string) => slashes.length % 2 ? match : `${slashes}\\|`);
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
  const row = (cells: string[]) => `| ${cells.map(value => escapeCellPipes(value).trim()).join(' | ')} |`;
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

export function planMarkdownTableEdits({ source, tableFrom, actions, splitOverlaps }: { source: string; tableFrom: number; actions: readonly TableEdit[]; splitOverlaps?: boolean }): SourcePatch[] {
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
  const transforms: LayoutTransform[] = [];
  for (const action of actions) {
    if (!table) fail();
    if (action.kind === 'sort_rows') {
      const sorted = sortMarkdownTable(table, action);
      table = sorted.table;
      transforms.push(editTableLayout(action, sorted.order));
      if (lineOrder) { const previous = lineOrder; lineOrder = sorted.order.map(i => previous[i]!); }
    } else {
      table = action.kind === 'paste_cells' ? pasteMarkdownTableCells(table, action) : changeMarkdownTable(table, action);
      transforms.push(editTableLayout(action));
    }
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
  return refreshTableLayout(source, tableFrom, patches, ranges => transforms.reduce((value, transform) => transform(value), ranges), splitOverlaps);
}
