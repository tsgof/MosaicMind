import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { planMarkdownVideoCover, queryMarkdownVideoCovers, verifyMarkdownVideoCover,
  videoCoverCandidateSchema, videoCoverPlanSchema, videoCoverTargetSchema } from './markdownVideoCover';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import type { RunTableEditTool } from './runFixedTableEdit';

const snapshot = requests.notes_patch.omit({ patches: true, operationId: true });
const offset = z.number().int().nonnegative();
export const videoCoverQuery = {
  name: 'markdown_video_covers_v1' as const,
  description: '查询固定活动 Markdown 快照中的视频引用、封面和正文受管图片候选；分别分页，每页最多 64 项。不读取资源文件。需 draft_read。',
  input: snapshot.extend({ videoOffset: offset.default(0), imageOffset: offset.default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    videos: z.array(videoCoverTargetSchema).max(64), images: z.array(videoCoverCandidateSchema).max(64),
    nextVideoOffset: offset.nullable(), nextImageOffset: offset.nullable() }),
};
export const videoCoverSet = {
  name: 'markdown_video_cover_set_v1' as const,
  description: '按固定活动 Markdown 原文设置或移除同一文档受管视频封面。授权图片须来自当前正文；不联网，不上传，不读取视频。需 draft_read 和 edit；沿原操作 ID 一次撤销、查询、取消和重试。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: videoCoverPlanSchema }), output: commandRegistry.notes_patch!.output,
};

export async function runVideoCoverQuery(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { videoOffset, imageOffset, ...request } = videoCoverQuery.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, request, signal);
  let catalog;
  try { if (source !== null) catalog = queryMarkdownVideoCovers(source); }
  catch (error) {
    return videoCoverQuery.output.parse({ version: 1, result: { ...result, state: 'failed', error: {
      code: 'invalid_arguments', next: 'correct_arguments', retryable: false, message: error instanceof Error ? error.message : String(error),
    } }, videos: [], images: [], nextVideoOffset: null, nextImageOffset: null });
  }
  const videos = catalog?.videos.filter(video => video.videoFrom >= videoOffset) ?? [];
  const images = catalog?.images.filter(image => image.imageFrom >= imageOffset) ?? [];
  return videoCoverQuery.output.parse({ version: 1, result, videos: videos.slice(0, 64), images: images.slice(0, 64),
    nextVideoOffset: videos[64]?.videoFrom ?? null, nextImageOffset: images[64]?.imageFrom ?? null });
}

export type RunVideoCoverTool = RunTableEditTool & ((name: 'scope_get', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>);

export async function runVideoCoverSet(run: RunVideoCoverTool, input: unknown, signal?: AbortSignal) {
  const { operationId, plan, ...request } = videoCoverSet.input.parse(input);
  const { source, result } = await readActiveMarkdownSnapshot(run, request, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, request, result, signal);
    if (failure) return videoCoverSet.output.parse({ ...failure, operationId, data: {} });
  }
  if (source !== null && plan.posterId) {
    const scopeResult = await run('scope_get', {}, signal);
    if (scopeResult.error || scopeResult.state === 'cancelled') return videoCoverSet.output.parse({ ...scopeResult, operationId, data: {} });
    const scope = scopeResult.data.scope;
    if (!scope?.actions.includes('edit') || scope.projectId !== request.projectId ||
      (scope.objects !== 'all' && !scope.objects.includes(request.noteId)))
      return videoCoverSet.output.parse({ ...result, operationId, state: 'failed', data: {}, error: {
        code: 'permission_denied', next: 'authorize', retryable: false, message: '当前连接无权修改此视频封面。',
      } });
  }
  let patches;
  try {
    if (source !== null && source !== plan.source) throw new Error('原文与活动快照不符。');
    patches = planMarkdownVideoCover(plan);
    if (source !== null && plan.posterId && !signal?.aborted) await verifyMarkdownVideoCover(request.noteId, plan.posterId);
  } catch (error) {
    return videoCoverSet.output.parse({ ...result, operationId, state: 'failed', data: {}, error: { code: 'invalid_arguments',
      next: 'correct_arguments', retryable: false, message: error instanceof Error ? error.message : '封面校验未通过。' } });
  }
  return videoCoverSet.output.parse(await run('notes_patch', { ...request, operationId, patches }, signal));
}

export const videoCoverDescriptors = () => [videoCoverQuery, videoCoverSet].map(tool => ({
  name: tool.name, description: tool.description, inputSchema: z.toJSONSchema(tool.input),
  outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: tool === videoCoverQuery, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));
