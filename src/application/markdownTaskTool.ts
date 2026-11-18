import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { markdownTaskPlan, planMarkdownTask, queryMarkdownTasks } from './markdownTasks';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

const offset = z.number().int().nonnegative();
const snapshotSchema = requests.notes_patch.omit({ patches: true, operationId: true });
const errorFor = (message: string) => ({ code: 'invalid_arguments' as const, next: 'correct_arguments' as const, retryable: false, message });
export const markdownTasksTool = {
  name: 'markdown_tasks_v1' as const,
  description: '固定活动 Markdown 草稿的 GFM 任务状态查询。按原始 UTF-16 位置分页，每页 64；需 read + draft_read。',
  input: snapshotSchema.extend({ sourceOffset: offset.default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    tasks: z.array(z.strictObject({ id: z.string(), itemFrom: offset, markerFrom: offset, checked: z.boolean() })).max(64), nextSourceOffset: offset.nullable() }),
};
export const markdownTaskSetTool = {
  name: 'markdown_task_set_v1' as const,
  description: '给定 markdown_tasks_v1 的 itemFrom 和固定草稿原文，将活动 GFM 任务改为指定状态。只改标记字符；需 read + draft_read + edit。沿 notes_patch、原 operationId、一次撤销及 operations_get/cancel/retry；不自动保存。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: markdownTaskPlan }),
  output: commandRegistry.notes_patch!.output,
};
type Run<N extends 'notes_state' | 'notes_read' | 'notes_patch'> = (name: N, args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>;
export async function runMarkdownTasks(run: Run<'notes_read'>, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownTasksTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  try {
    const items = source === null ? [] : queryMarkdownTasks(source).filter(item => item.itemFrom >= sourceOffset);
    return markdownTasksTool.output.parse({ version: 1, result, nextSourceOffset: items[64]?.itemFrom ?? null,
      tasks: items.slice(0, 64).map(({ itemFrom, markerFrom, checked }) => ({ id: `${snapshot.sessionId}:${snapshot.localVersion}:${itemFrom}`, itemFrom, markerFrom, checked })) });
  } catch (reason) {
    return markdownTasksTool.output.parse({ version: 1, result: { ...result, state: 'failed', data: {}, error: errorFor(String(reason)) }, tasks: [], nextSourceOffset: null });
  }
}
export async function runMarkdownTaskSet(run: Run<'notes_state' | 'notes_read' | 'notes_patch'>, input: unknown, signal?: AbortSignal) {
  const { plan, operationId, ...snapshot } = markdownTaskSetTool.input.parse(input);
  const output = markdownTaskSetTool.output;
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  const invalid = (message: string) => output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId, noteId: snapshot.noteId,
    sessionId: snapshot.sessionId, localVersion: snapshot.localVersion, revision: snapshot.expectedRevision, state: 'failed', data: {}, error: errorFor(message) });
  if (source !== null && source !== plan.source) return invalid('提供的原文与固定活动快照不一致。');
  let patches;
  try { patches = planMarkdownTask(plan); }
  catch (reason) { return invalid(String(reason)); }
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches }, signal));
}
export const markdownTaskDescriptors = () => [markdownTasksTool, markdownTaskSetTool].map(tool => ({
  name: tool.name, description: tool.description, inputSchema: z.toJSONSchema(tool.input),
  outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: tool === markdownTasksTool, destructiveHint: tool === markdownTaskSetTool, idempotentHint: true, openWorldHint: false },
}));
