import { planTapdTableImport } from '../editor/markdownTapdImport';
import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { runFixedTablePatch, type RunTableEditTool } from './runFixedTableEdit';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import { planMarkdownTableCellInput } from '../editor/markdownTables';
import { planTableLayout } from '../editor/markdownTableLayoutPlan';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { listLayoutTables, tableMergeRangeSchema } from '../services/markdownTableLayout';

const index = z.number().int().nonnegative();
const cell = { row: index.max(99), column: index.max(31) };
const base = requests.notes_patch.omit({ patches: true });
const action = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('merge'), range: tableMergeRangeSchema }),
  z.strictObject({ kind: z.literal('split'), ...cell }),
  z.strictObject({ kind: z.literal('import_tapd') }),
  z.strictObject({ kind: z.literal('discard_invalid') }),
  z.strictObject({ kind: z.literal('set_nested_cell'), ...cell, value: z.string().max(8192) }),
]);
export const markdownComplexTableEdit = {
  name: 'markdown_complex_table_edit_v1',
  description: '在固定活动 Markdown 快照编辑引用/脚注单元格，合并/拆分 GFM 表格布局，或显式导入受支持的 TAPD 块；不能隐藏非空值，需用户在界面确认。行0为表头，列和数据行使用零基网格坐标。沿 notes_patch 原回执，不保存。',
  input: base.extend({ source: z.string().max(262144), tableFrom: index, action }),
  output: commandRegistry.notes_patch!.output,
} as const;
export const markdownComplexTableQuery = {
  name: 'markdown_complex_tables_v1',
  description: '读取固定活动 Markdown 快照中顶层、引用及脚注 GFM 表格与合并范围，不披露单元格正文。需 draft_read，按 UTF-16 sourceOffset 分页。',
  input: base.omit({ operationId: true }).extend({ sourceOffset: index.default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    tables: z.array(z.strictObject({ id: z.string(), tableFrom: index, rows: index, columns: index,
      layout: z.enum(['plain', 'merged', 'invalid']), ranges: z.array(tableMergeRangeSchema).max(1000) })).max(64), nextSourceOffset: index.nullable() }),
} as const;

export async function runComplexTableQuery(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownComplexTableQuery.input.parse(input);
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const tables = source === null ? [] : listLayoutTables(analyzeMarkdown(source, 'references').ast, source)
    .filter(entry => entry.table.position!.start.offset! >= sourceOffset).sort((a, b) => a.table.position!.start.offset! - b.table.position!.start.offset!);
  return markdownComplexTableQuery.output.parse({ version: 1, result, tables: tables.slice(0, 64).map(({ table, marker, ranges }) => {
    const tableFrom = table.position!.start.offset!;
    return { id: `${snapshot.sessionId}:${snapshot.localVersion}:${tableFrom}`, tableFrom, rows: table.children.length,
      columns: table.align?.length ?? table.children[0]?.children.length ?? 0, layout: ranges ? 'merged' : marker ? 'invalid' : 'plain', ranges: ranges ?? [] };
  }), nextSourceOffset: tables[64]?.table.position!.start.offset ?? null });
}

export function runComplexTableEdit(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { source, tableFrom, action, ...snapshot } = markdownComplexTableEdit.input.parse(input);
  return runFixedTablePatch(run, snapshot, source, '没有需要应用的表格修改。', () => {
    if (action.kind === 'set_nested_cell') return planMarkdownTableCellInput({ source, tableFrom, row: action.row, column: action.column, nested: true }, action.value);
    if (action.kind === 'import_tapd') return planTapdTableImport(source, tableFrom).patches;
    const plan = planTableLayout(source, tableFrom, action);
    if (plan.hidden.length) throw new Error('合并会隐藏非空数据，请在工作台预览并确认。');
    return plan.patches;
  }, signal);
}

export const complexTableDescriptors = () => [markdownComplexTableQuery, markdownComplexTableEdit].map(tool => ({
  name: tool.name, description: tool.description, inputSchema: z.toJSONSchema(tool.input),
  outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: tool === markdownComplexTableQuery, destructiveHint: tool === markdownComplexTableEdit, idempotentHint: true, openWorldHint: false },
}));
