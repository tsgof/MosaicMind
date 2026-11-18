import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { planTableChart, tableChartPlanSchema, tableChartPreviewSchema, tableChartSelectionSchema } from './markdownTableChart';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

const snapshotSchema = requests.notes_patch.omit({ operationId: true, patches: true });
export const markdownTableChartPreviewTool = {
  name: 'markdown_table_chart_preview_v1' as const,
  description: '从固定活动 Markdown 表格生成离线图表预览方案（Mermaid 源码及数据，不写正文）。先用 markdown_tables_v1 取得 tableFrom；按零起始索引选择不同的类别和数值列。需 read + draft_read。',
  input: snapshotSchema.extend({ selection: tableChartSelectionSchema }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output, preview: tableChartPreviewSchema.nullable() }),
};
export const markdownTableChartInsertTool = {
  name: 'markdown_table_chart_insert_v1' as const,
  description: '显式插入已审阅的图表快照，将预览的 mermaid 原样作为 reviewedMermaid；plan.source 为同一固定草稿原文。需 read + draft_read + edit，仅在活动表格下插入，一次撤销，不保存、不外发。用 operations_get/cancel/retry 继续原 operationId；修改或删除产物用 notes_patch。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tableChartPlanSchema, reviewedMermaid: z.string().max(4096) }),
  output: commandRegistry.notes_patch!.output,
};

type Run<T extends string> = (name: T, args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>;
const invalid = (message: string) => ({ code: 'invalid_arguments' as const, next: 'correct_arguments' as const, retryable: false, message });
const messageFor = (error: unknown) => error instanceof Error ? error.message : String(error);
export async function runMarkdownTableChartPreview(run: Run<'notes_read'>, input: unknown, signal?: AbortSignal) {
  const { selection, ...snapshot } = markdownTableChartPreviewTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const output = markdownTableChartPreviewTool.output;
  if (source === null) return output.parse({ version: 1, result, preview: null });
  try {
    const { preview } = planTableChart({ ...selection, source });
    return output.parse({ version: 1, result, preview });
  } catch (error) {
    return output.parse({ version: 1, result: { ...result, state: 'failed', data: {}, error: invalid(messageFor(error)) }, preview: null });
  }
}
export async function runMarkdownTableChartInsert(run: Run<'notes_state' | 'notes_read' | 'notes_patch'>, input: unknown, signal?: AbortSignal) {
  const { plan, reviewedMermaid, operationId, ...snapshot } = markdownTableChartInsertTool.input.parse(input);
  const output = markdownTableChartInsertTool.output;
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  let patch;
  try {
    if (source !== null && source !== plan.source) throw new Error('原文与固定活动快照不符，请重新预览。');
    const planned = planTableChart(plan);
    if (planned.preview.mermaid !== reviewedMermaid) throw new Error('预览与当前计划不同，请重新审阅。');
    patch = planned.patch;
  } catch (error) {
    return output.parse({ ...result, operationId, state: 'failed', data: {}, error: invalid(messageFor(error)) });
  }
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches: [patch] }, signal));
}
export const markdownTableChartDescriptors = () => [markdownTableChartPreviewTool, markdownTableChartInsertTool].map(tool => ({
  name: tool.name, description: tool.description,
  inputSchema: z.toJSONSchema(tool.input), outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: tool === markdownTableChartPreviewTool, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));
