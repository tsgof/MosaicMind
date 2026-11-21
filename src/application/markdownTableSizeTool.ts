import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import type { RunTableEditTool } from './runFixedTableEdit';
import { planMarkdownTableSize, tableSizePlanSchema } from '../editor/markdownTableSize';

export const markdownTableSizeTool = {
  name: 'markdown_table_size_insert_v1' as const,
  description:
    '在固定活动 Markdown 原文中插入指定尺寸的顶层 GFM 表格。columns 和 dataRows 均为 1–9，数据行不含表头；anchor/head 为原始 UTF-16 坐标，保留选中文字，只在选择末端插入。需 draft_read 与 edit；一次撤销，不保存。状态、取消、重试与幂等按原 notes_patch operationId。查询或后续修改沿 markdown_tables_v1 和 markdown_table_v1。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tableSizePlanSchema }),
  output: commandRegistry.notes_patch!.output,
};

export async function runMarkdownTableSize(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { operationId, plan, ...snapshot } = markdownTableSizeTool.input.parse(input);
  const output = markdownTableSizeTool.output;
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  let patch;
  try {
    if (source !== null && source !== plan.source) throw new Error('原文与固定活动快照不符。');
    patch = planMarkdownTableSize(plan);
  } catch (error) {
    return output.parse({
      ...result,
      operationId,
      state: 'failed',
      data: {},
      error: {
        code: 'invalid_arguments',
        next: 'correct_arguments',
        message: error instanceof Error ? error.message : String(error),
        retryable: false,
      },
    });
  }
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches: [patch] }, signal));
}

export const markdownTableSizeDescriptor = () => ({
  name: markdownTableSizeTool.name,
  description: markdownTableSizeTool.description,
  inputSchema: z.toJSONSchema(markdownTableSizeTool.input),
  outputSchema: { ...z.toJSONSchema(markdownTableSizeTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
});
