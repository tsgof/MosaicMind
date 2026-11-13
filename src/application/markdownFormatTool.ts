import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { markdownFormatPlanSchema, planMarkdownFormat } from '../editor/markdownFormatting';

export const markdownFormatTool = {
  name: 'markdown_format_v1' as const,
  description: '独立 v1 格式工具：给定 notes_read 的固定 Markdown 原文、原始 UTF-16 选区及 notes_state 会话/version，按宿主同一格式命令生成局部补丁。仅当前活动对象，需 edit；沿 notes_patch 单次撤销/原 operationId 幂等，不保存。operations_get/cancel/retry 继续查询同一 notes_patch 任务。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: markdownFormatPlanSchema }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownFormatTool(run: (name: 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, ...args } = markdownFormatTool.input.parse(input);
  let patches;
  try { patches = planMarkdownFormat(plan); }
  catch {
    return markdownFormatTool.output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId: args.operationId, state: 'failed',
      noteId: args.noteId, sessionId: args.sessionId, localVersion: args.localVersion, revision: args.expectedRevision, data: {},
      error: { code: 'invalid_arguments', next: 'none', retryable: false, message: '格式或选区不可用：请核对完整固定原文、UTF-16 边界及代码/多选限制。' } });
  }
  return markdownFormatTool.output.parse(await run('notes_patch', { ...args, patches }, signal));
}
export const markdownFormatDescriptor = () => ({ name: markdownFormatTool.name, description: markdownFormatTool.description,
  inputSchema: z.toJSONSchema(markdownFormatTool.input), outputSchema: { ...z.toJSONSchema(markdownFormatTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } });
