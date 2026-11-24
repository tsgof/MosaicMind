import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { markdownInlineColorPlanSchema, planInlineColor } from '../editor/markdownFormatting';

export const markdownInlineColorTool = {
  name: 'markdown_inline_color_v1' as const,
  description: '为当前活动 Markdown 固定原文选区应用、合并或清除六位 HEX 文字与背景颜色。与 UI 共用原文事务，继承 notes_patch 授权、IME、版本/冲突、原 operationId 幂等、撤销与任务查询/取消/重试；不保存正文。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: markdownInlineColorPlanSchema }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownInlineColorTool(run: (name: 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, ...args } = markdownInlineColorTool.input.parse(input);
  let patches;
  try { patches = planInlineColor(plan); }
  catch {
    return markdownInlineColorTool.output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId: args.operationId, state: 'failed',
      noteId: args.noteId, sessionId: args.sessionId, localVersion: args.localVersion, revision: args.expectedRevision, data: {},
      error: { code: 'invalid_arguments', next: 'none', retryable: false, message: '选区不可用，请核对原文、UTF-16 边界、代码和多选限制。' } });
  }
  return markdownInlineColorTool.output.parse(await run('notes_patch', { ...args, patches }, signal));
}
export const markdownInlineColorDescriptor = () => ({ name: markdownInlineColorTool.name, description: markdownInlineColorTool.description,
  inputSchema: z.toJSONSchema(markdownInlineColorTool.input), outputSchema: { ...z.toJSONSchema(markdownInlineColorTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } });
