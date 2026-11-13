import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { markdownTocPlanSchema, planMarkdownToc } from '../editor/markdownFormatting';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { headingId, tocBlocks } from '../services/markdownToc';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

export const markdownTocTool = {
  name: 'markdown_toc_v1' as const,
  description: '在当前活动 Markdown 插入 Cherry [toc] 自动目录。plan 使用 notes_read 的固定原文、原始 UTF-16 选区与换行类型；沿宿主同一格式命令/notes_patch 单次事务及撤销，不覆盖选中文字，不保存。需 edit；notes_state 会话/version/revision 与原 operationId 保持幂等，operations_get/cancel/retry 沿原任务。删除或移动目录使用 markdown_toc_query_v1 返回的位置与 notes_patch。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: markdownTocPlanSchema }),
  output: commandRegistry.notes_patch!.output,
};
export async function runMarkdownTocTool(run: (name: 'notes_patch', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { plan, ...args } = markdownTocTool.input.parse(input);
  let patches;
  try { patches = planMarkdownToc(plan); }
  catch {
    return markdownTocTool.output.parse({ version: 1, correlationId: crypto.randomUUID(), operationId: args.operationId, state: 'failed',
      noteId: args.noteId, sessionId: args.sessionId, localVersion: args.localVersion, revision: args.expectedRevision, data: {},
      error: { code: 'invalid_arguments', next: 'none', retryable: false, message: '目录插入位置不可用，请核对固定原文、选区边界及代码/多选限制。' } });
  }
  return markdownTocTool.output.parse(await run('notes_patch', { ...args, patches }, signal));
}
export const markdownTocQueryTool = {
  name: 'markdown_toc_query_v1' as const,
  description: '查询当前活动 Markdown 固定草稿的自动目录标记和标题，绑定 sessionId/localVersion，返回原始 UTF-16 范围、稳定快照 ID、层级、纯文本与安全锚点。需 draft_read，最多262144 UTF-16原文，每页最多64项，sourceOffset分页；撤权/冲突/取消不披露条目。插入使用 markdown_toc_v1，修改/删除使用 notes_patch，查询本身不移动光标或修改正文。',
  input: requests.notes_patch.omit({ patches: true, operationId: true }).extend({ sourceOffset: z.number().int().nonnegative().default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    entries: z.array(z.strictObject({ id: z.string().max(128), kind: z.enum(['toc', 'heading']), from: z.number().int().nonnegative(), to: z.number().int().nonnegative(), depth: z.number().int().min(0).max(6), text: z.string(), key: z.string() })).max(64),
    nextSourceOffset: z.number().int().nonnegative().nullable() }),
};
export async function runMarkdownTocQueryTool(run: (name: 'notes_read', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownTocQueryTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) return markdownTocQueryTool.output.parse({ version: 1, result, entries: [], nextSourceOffset: null });
  const derived = analyzeMarkdown(source).derived!;
  const entries = [...tocBlocks(derived, source).map(block => ({ kind: 'toc' as const, from: block.start, to: block.end, depth: 0, text: source.slice(block.start, block.end), key: '' })),
    ...derived.outline.map(entry => ({ kind: 'heading' as const, from: entry.start, to: entry.end, depth: entry.depth, text: entry.text, key: headingId(entry.start) }))]
    .filter(entry => entry.from >= sourceOffset).sort((a, b) => a.from - b.from);
  return markdownTocQueryTool.output.parse({ version: 1, result, entries: entries.slice(0, 64).map(entry => ({ ...entry, id: `${snapshot.sessionId}:${snapshot.localVersion}:${entry.from}` })), nextSourceOffset: entries[64]?.from ?? null });
}
const descriptor = (tool: typeof markdownTocTool | typeof markdownTocQueryTool, readOnly: boolean) => ({ name: tool.name, description: tool.description,
  inputSchema: z.toJSONSchema(tool.input), outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, idempotentHint: true, openWorldHint: false } });
export const markdownTocDescriptor = () => descriptor(markdownTocTool, false);
export const markdownTocQueryDescriptor = () => descriptor(markdownTocQueryTool, true);
