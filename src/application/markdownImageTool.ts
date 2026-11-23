import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { imagePlanV1Schema, planMarkdownImage } from '../editor/markdownImages';

export const markdownImageTool = {
  name: 'markdown_image_v1' as const,
  description: '调整活动 Markdown 中一处受管图片：以 notes_state/notes_read 固定原文、会话/version 和原始 UTF-16 imageFrom（包装语法起点），set 完整 presentation {width:null或1–4096px/1–100%,align:inline/left/center/right}，reset 恢复原尺寸行内，delete 仅删除引用。高度等比，宽度不超过正文列；保持资源ID、图片原文/alt/title/共享定义，不读取新文件。最多262144 UTF-16。沿 notes_patch 原授权/edit、一次撤销、不自动保存；operationId及 operations_get/cancel/retry 复用原任务。新建/替换资源须用户通过原资源选择/确认入口；裁剪未接入。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: imagePlanV1Schema }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownImageTool(run: (name: 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, ...args } = markdownImageTool.input.parse(input);
  let patches;
  try { patches = planMarkdownImage(plan); }
  catch {
    return markdownImageTool.output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId: args.operationId, state: 'failed',
      noteId: args.noteId, sessionId: args.sessionId, localVersion: args.localVersion, revision: args.expectedRevision, data: {},
      error: { code: 'invalid_arguments', next: 'none', retryable: false, message: '图片计划无效或未改变：请核对固定原文、受管图片起点、尺寸范围和安全包装语法。' } });
  }
  return markdownImageTool.output.parse(await run('notes_patch', { ...args, patches }, signal));
}
export const markdownImageDescriptor = () => ({ name: markdownImageTool.name, description: markdownImageTool.description,
  inputSchema: z.toJSONSchema(markdownImageTool.input), outputSchema: { ...z.toJSONSchema(markdownImageTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } });
