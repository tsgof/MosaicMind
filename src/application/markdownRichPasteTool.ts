import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { planRichPaste, richPastePlanSchema } from '../editor/richPaste';

export const markdownRichPasteTool = {
  name: 'markdown_rich_paste_v1' as const,
  description: '将调用者明确提供的 Word/网页 HTML 转为 Markdown，插入/替换当前活动对象固定快照的 UTF-16 from..to；不读取系统剪贴板、不联网、不读取图片。标题/强调/列表/链接/代码/简单表格；图片占位、复杂表格降级并返回 warnings。先 notes_read/notes_state 获取原文与会话/version/revision。沿 notes_patch 的 edit 授权、单次撤销、原 operationId 幂等及 operations_get/cancel/retry；不自动保存。HTML最多1MiB，原文及转换结果256Ki UTF-16，20000 DOM节点/64层。删除粘贴内容可用原文撤销或 notes_patch。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: richPastePlanSchema }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_patch!.output, warnings: z.array(z.string()).max(8) }),
};
export async function runMarkdownRichPasteTool(run: (name: 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, ...args } = markdownRichPasteTool.input.parse(input);
  let converted;
  try { converted = planRichPaste(plan); }
  catch {
    return markdownRichPasteTool.output.parse({ version: 1, warnings: [], result: {
      version: 1, correlationId: crypto.randomUUID(), operationId: args.operationId, state: 'failed',
      noteId: args.noteId, sessionId: args.sessionId, localVersion: args.localVersion, revision: args.expectedRevision, data: {},
      error: { code: 'invalid_arguments', next: 'none', retryable: false, message: '富内容转换失败：请核对固定原文、选区、HTML及容量限制；原文未改变。' },
    } });
  }
  const result = await run('notes_patch', { ...args, patches: converted.patches }, signal);
  return markdownRichPasteTool.output.parse({ version: 1, result, warnings: converted.warnings });
}
export const markdownRichPasteDescriptor = () => ({ name: markdownRichPasteTool.name, description: markdownRichPasteTool.description,
  inputSchema: z.toJSONSchema(markdownRichPasteTool.input), outputSchema: { ...z.toJSONSchema(markdownRichPasteTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } });
