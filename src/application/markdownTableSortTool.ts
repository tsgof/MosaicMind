import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { tableSortActionSchema } from '../editor/markdownTableSort';
import { tablePlanSchema } from '../editor/markdownTables';
import { runFixedTableEdit, type RunTableEditTool } from './runFixedTableEdit';

export const markdownTableSortTool = {
  name: 'markdown_table_sort_v1' as const,
  description: '按指定列稳定排序活动 Markdown 顶层 GFM 表格的数据行，保留表头/对齐及原始行文本；空白始终末尾。先用 markdown_tables_v1 与 notes_read 取得表格和完整固定原文，列从0起；by 为自然文本或十进制数字。需 read + draft_read + edit；沿 notes_patch 写一次并支持撤销，不保存，operations_get/cancel/retry 继续原 operationId。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tablePlanSchema.omit({ actions: true }).extend({ sort: tableSortActionSchema.omit({ kind: true }) }) }),
  output: commandRegistry.notes_patch!.output,
};
export function runMarkdownTableSort(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { plan, ...request } = markdownTableSortTool.input.parse(input);
  return runFixedTableEdit(run, request, { source: plan.source, tableFrom: plan.tableFrom,
    action: { ...plan.sort, kind: 'sort_rows' }, unchanged: '当前行顺序没有改变。' }, signal);
}
export const markdownTableSortDescriptor = () => ({
  name: markdownTableSortTool.name, description: markdownTableSortTool.description, inputSchema: z.toJSONSchema(markdownTableSortTool.input),
  outputSchema: { ...z.toJSONSchema(markdownTableSortTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
});
