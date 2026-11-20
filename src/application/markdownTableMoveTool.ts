import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { tableMoveActionSchema } from '../editor/markdownTableMove';
import { tablePlanSchema } from '../editor/markdownTables';
import { runFixedTableEdit, type RunTableEditTool } from './runFixedTableEdit';

export const markdownTableMoveTool = {
  name: 'markdown_table_move_v1' as const,
  description: '移动活动 Markdown 顶层 GFM 表格的一条数据行或一列。先用 markdown_tables_v1 和 notes_read 取得表格起点与完整固定原文。from/to 是移动前/后的零基索引，行0是表头不可移动。列与对齐一同移动；不规则行不可移动列。需要 read + draft_read + edit，沿 notes_patch 和原 operationId 回执，可一次撤销，不保存。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tablePlanSchema.omit({ actions: true }).extend({ move: tableMoveActionSchema }) }),
  output: commandRegistry.notes_patch!.output,
};
export function runMarkdownTableMove(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { plan, ...request } = markdownTableMoveTool.input.parse(input);
  const { source, tableFrom, move } = plan;
  return runFixedTableEdit(run, request, { source, tableFrom, action: move, unchanged: '行列顺序没有改变，未写入。' }, signal);
}
export const markdownTableMoveDescriptor = () => ({
  name: markdownTableMoveTool.name, description: markdownTableMoveTool.description, inputSchema: z.toJSONSchema(markdownTableMoveTool.input),
  outputSchema: { ...z.toJSONSchema(markdownTableMoveTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
});
