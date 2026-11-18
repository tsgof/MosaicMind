import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { linkPlanSchema, planMarkdownLink, queryMarkdownLinks } from './markdownLinkActions';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';

const offset = z.number().int().nonnegative();
export const markdownLinkQueryTool = {
  name: 'markdown_links_v1' as const,
  description:
    '查询固定活动 Markdown 草稿中可就地修改的单行 HTTP/HTTPS 行内链接。按原始 UTF-16 位置分页，每页64项，ID绑定会话/localVersion；需 draft_read。引用和自动链接不在此工具范围。',
  input: requests.notes_patch.omit({ patches: true, operationId: true }).extend({ sourceOffset: offset.default(0) }),
  output: z.strictObject({
    version: z.literal(1),
    result: commandRegistry.notes_read!.output,
    links: z
      .array(z.strictObject({ id: z.string().max(128), from: offset, to: offset, url: z.string().max(4096) }))
      .max(64),
    nextSourceOffset: offset.nullable(),
  }),
};
export const markdownLinkTool = {
  name: 'markdown_link_v1' as const,
  description:
    '修改当前活动 Markdown 的一处链接地址或取消链接并保留原文标签。使用 markdown_links_v1 的 from、notes_read 的固定 source。需 draft_read 验证固定原文，沿 notes_patch 的 edit 授权、原始 operationId、任务控制和一次撤销，不打开 URL、不自动保存。新建沿 markdown_format_v1 的 link 或 notes_patch。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: linkPlanSchema }),
  output: commandRegistry.notes_patch!.output,
};
type Run<T extends 'notes_read' | 'notes_patch' | 'notes_state'> = (
  name: T,
  args: unknown,
  signal?: AbortSignal,
) => Promise<ApplicationResult>;
export async function runMarkdownLinkQueryTool(run: Run<'notes_read'>, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownLinkQueryTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const links = source === null ? [] : queryMarkdownLinks(source).filter((item) => item.from >= sourceOffset);
  return markdownLinkQueryTool.output.parse({
    version: 1,
    result,
    links: links.slice(0, 64).map(({ from, to, url }) => ({
      id: `${snapshot.sessionId}:${snapshot.localVersion}:${from}`,
      from,
      to,
      url,
    })),
    nextSourceOffset: links[64]?.from ?? null,
  });
}
export async function runMarkdownLinkTool(
  run: Run<'notes_patch' | 'notes_read' | 'notes_state'>,
  input: unknown,
  signal?: AbortSignal,
) {
  const { plan, operationId, ...snapshot } = markdownLinkTool.input.parse(input);
  const invalid = (message: string) =>
    markdownLinkTool.output.parse({
      version: 1,
      correlationId: crypto.randomUUID(),
      operationId,
      state: 'failed',
      noteId: snapshot.noteId,
      sessionId: snapshot.sessionId,
      localVersion: snapshot.localVersion,
      revision: snapshot.expectedRevision,
      data: {},
      error: { code: 'invalid_arguments', next: 'correct_arguments', retryable: false, message },
    });
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failed = () => markdownLinkTool.output.parse({ ...result, operationId, data: {} });
    if (result.error?.code !== 'version_conflict') return failed();
    // An old request can obtain its original patch receipt, but must never
    // become writable if a caller supplied a future localVersion. Only pass
    // the unchanged request through when this snapshot cannot become active.
    const current = await run('notes_state', { projectId: snapshot.projectId, noteId: snapshot.noteId }, signal);
    if (current.state !== 'queried' || current.error)
      return markdownLinkTool.output.parse({ ...current, operationId, data: {} });
    if (
      current.sessionId === snapshot.sessionId &&
      !((current.localVersion ?? 0) > snapshot.localVersion || (current.revision ?? 0) > snapshot.expectedRevision)
    )
      return failed();
  }
  if (source !== null && source !== plan.source) return invalid('提供的原文与固定活动快照不一致；请重新读取原文。');
  let patches;
  try {
    patches = planMarkdownLink(plan);
  } catch (reason) {
    return invalid(reason instanceof Error ? reason.message : String(reason));
  }
  return markdownLinkTool.output.parse(await run('notes_patch', { ...snapshot, operationId, patches }, signal));
}
export const markdownLinkDescriptors = () =>
  [markdownLinkTool, markdownLinkQueryTool].map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input),
    outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
    annotations: {
      readOnlyHint: tool === markdownLinkQueryTool,
      destructiveHint: tool === markdownLinkTool,
      idempotentHint: true,
      openWorldHint: false,
    },
  }));
