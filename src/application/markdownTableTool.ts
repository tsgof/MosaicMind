import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { planMarkdownTable, tablePlanSchema } from '../editor/markdownTables';

export const markdownTableTool = {
  name: 'markdown_table_v1' as const,
  description: '可视表格同源 v1 工具：先用 notes_read/notes_state 读取活动 Markdown 固定原文和会话/version，再给出顶层 GFM 表格的原始 UTF-16 起点 tableFrom 与顺序动作。支持单元格行内 Markdown、增删行列、列对齐和删除表格；第0行为固定表头，插行从1起，列从0起。最多100行/32列/2000格/262144 UTF-16原文。仅 edit 授权当前活动对象，沿 notes_patch 单次事务/撤销，不自动保存；原 operationId 幂等及 operations_get/cancel/retry 继续同一任务。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: tablePlanSchema }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownTableTool(run: (name: 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, ...args } = markdownTableTool.input.parse(input);
  let patches;
  try { patches = planMarkdownTable(plan); }
  catch {
    return markdownTableTool.output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId: args.operationId, state: 'failed',
      noteId: args.noteId, sessionId: args.sessionId, localVersion: args.localVersion, revision: args.expectedRevision, data: {},
      error: { code: 'invalid_arguments', next: 'none', retryable: false, message: '表格计划无效：请核对固定原文、顶层 GFM 表格起点、行列边界及容量限制。' } });
  }
  return markdownTableTool.output.parse(await run('notes_patch', { ...args, patches }, signal));
}
export const markdownTableDescriptor = () => ({ name: markdownTableTool.name, description: markdownTableTool.description,
  inputSchema: z.toJSONSchema(markdownTableTool.input), outputSchema: { ...z.toJSONSchema(markdownTableTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } });
