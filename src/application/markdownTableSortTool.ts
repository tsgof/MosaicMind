import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { tableSortActionSchema } from '../editor/markdownTableSort';
import { planMarkdownTableEdits, tablePlanSchema } from '../editor/markdownTables';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

export const markdownTableSortTool = {
  name: 'markdown_table_sort_v1' as const,
  description: '按指定列稳定排序活动 Markdown 顶层 GFM 表格的数据行，保留表头/对齐及原始行文本；空白始终末尾。先用 markdown_tables_v1 与 notes_read 取得表格和完整固定原文，列从0起；by 为自然文本或十进制数字。需 read + draft_read + edit；沿 notes_patch 写一次并支持撤销，不保存，operations_get/cancel/retry 继续原 operationId。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tablePlanSchema.omit({ actions: true }).extend({ sort: tableSortActionSchema.omit({ kind: true }) }) }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownTableSort(run: (name: 'notes_state' | 'notes_read' | 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, operationId, ...snapshot } = markdownTableSortTool.input.parse(input);
  const output = markdownTableSortTool.output;
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  const invalid = (message: string) => output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId, noteId: snapshot.noteId,
    sessionId: snapshot.sessionId, localVersion: snapshot.localVersion, revision: snapshot.expectedRevision, state: 'failed', data: {},
    error: { code: 'invalid_arguments', next: 'correct_arguments', retryable: false, message } });
  if (source !== null && source !== plan.source) return invalid('提供的原文与固定活动快照不一致。');
  let patches;
  try { patches = planMarkdownTableEdits({ source: plan.source, tableFrom: plan.tableFrom, actions: [{ ...plan.sort, kind: 'sort_rows' }] }); }
  catch (reason) { return invalid(reason instanceof Error ? reason.message : String(reason)); }
  if (!patches.length) return invalid('当前行顺序没有改变。');
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches }, signal));
}
export const markdownTableSortDescriptor = () => ({
  name: markdownTableSortTool.name, description: markdownTableSortTool.description, inputSchema: z.toJSONSchema(markdownTableSortTool.input),
  outputSchema: { ...z.toJSONSchema(markdownTableSortTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
});
