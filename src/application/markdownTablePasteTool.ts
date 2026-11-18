import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { tablePasteActionSchema } from '../editor/markdownTablePaste';
import { tablePlanSchema } from '../editor/markdownTables';
import { runFixedTableEdit, type RunTableEditTool } from './runFixedTableEdit';

export const markdownTablePasteTool = {
  name: 'markdown_table_paste_v1' as const,
  description: '把调用者提供的矩形单元格数据填入活动 Markdown 顶层 GFM 表格，不访问剪贴板。先用 markdown_tables_v1 与 notes_read 固定表格和完整原文；row（0 为表头）和 column 从0起，cells 为至少两格的矩形，空字符串清空格，越界整块拒绝。需 read + draft_read + edit；一次原文事务/撤销，原 operationId 与 operations_get/cancel/retry。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tablePlanSchema.omit({ actions: true }).extend({ paste: tablePasteActionSchema.omit({ kind: true }) }) }),
  output: commandRegistry.notes_patch!.output,
};

export function runMarkdownTablePaste(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { plan, ...request } = markdownTablePasteTool.input.parse(input);
  return runFixedTableEdit(run, request, { source: plan.source, tableFrom: plan.tableFrom,
    action: { kind: 'paste_cells', ...plan.paste }, unchanged: '粘贴区域没有变化。' }, signal);
}

export const markdownTablePasteDescriptor = () => ({
  name: markdownTablePasteTool.name, description: markdownTablePasteTool.description, inputSchema: z.toJSONSchema(markdownTablePasteTool.input),
  outputSchema: { ...z.toJSONSchema(markdownTablePasteTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
});
