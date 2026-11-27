import { z } from 'zod';
import { commandRegistry, requests } from './contracts';
import { canReplayStaleMarkdownPatch, readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import { imagePresentationSchema } from '../domain/markdownImagePresentation';
import { queryMarkdownImages } from '../editor/markdownImages';
import { imageStylePlanSchema, planMarkdownImageStyle } from './markdownImageStyle';
import type { RunTableEditTool } from './runFixedTableEdit';

const offset = z.number().int().nonnegative();
export const imageStylesTool = { name: 'markdown_image_styles_v1' as const,
  description: '查询已授权活动 Markdown 中受管图片引用的宽度、对齐、装饰和固定 UTF-16 起点。需 draft_read，不返回资源字节；每页最多 64 项。',
  input: requests.notes_patch.omit({ patches: true, operationId: true }).extend({ sourceOffset: offset.default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    images: z.array(z.strictObject({ id: z.string(), imageFrom: offset, presentation: imagePresentationSchema })).max(64), nextSourceOffset: offset.nullable() }),
};
export const imageStyleSetTool = { name: 'markdown_image_style_set_v1' as const,
  description: '按固定原文和图片包装起点设置单一装饰位或对齐，不改图片字节、替代文字、标题或共享定义。需 draft_read 与 edit；一次撤销，不自动保存。沿原 notes_patch operationId 查询、取消和重试。',
  input: requests.notes_patch.omit({ patches: true }).extend({ plan: imageStylePlanSchema }), output: commandRegistry.notes_patch!.output,
};
export async function runImageStyles(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = imageStylesTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const images = source === null ? [] : queryMarkdownImages(source).filter(item => item.from >= sourceOffset);
  return imageStylesTool.output.parse({ version: 1, result, images: images.slice(0, 64).map(item => ({
    id: `${snapshot.sessionId}:${snapshot.localVersion}:${item.from}`, imageFrom: item.from, presentation: item.presentation,
  })), nextSourceOffset: images[64]?.from ?? null });
}
export async function runImageStyleSet(run: RunTableEditTool, input: unknown, signal?: AbortSignal) {
  const { operationId, plan, ...snapshot } = imageStyleSetTool.input.parse(input);
  const output = imageStyleSetTool.output;
  const { source, result } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  if (source === null) {
    const failure = await canReplayStaleMarkdownPatch(run, snapshot, result, signal);
    if (failure) return output.parse({ ...failure, operationId, data: {} });
  }
  let patches;
  try {
    if (source !== null && source !== plan.source) throw new Error('原文与固定活动快照不符。');
    patches = planMarkdownImageStyle(plan).patches;
  } catch (error) {
    return output.parse({ ...result, operationId, state: 'failed', data: {}, error: { code: 'invalid_arguments',
      next: 'correct_arguments', retryable: false, message: error instanceof Error ? error.message : String(error) } });
  }
  return output.parse(await run('notes_patch', { ...snapshot, operationId, patches }, signal));
}
export const imageStyleDescriptors = () => [imageStylesTool, imageStyleSetTool].map(tool => ({
  name: tool.name, description: tool.description, inputSchema: z.toJSONSchema(tool.input),
  outputSchema: { ...z.toJSONSchema(tool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: tool === imageStylesTool, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));
