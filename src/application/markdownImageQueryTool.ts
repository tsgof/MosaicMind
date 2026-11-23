import { z } from 'zod';
import { commandRegistry, requests, type ApplicationResult } from './contracts';
import { imagePresentationV1Schema, staticImagePresentation } from '../domain/markdownImagePresentation';
import { queryMarkdownImages } from '../editor/markdownImages';
import { readActiveMarkdownSnapshot } from './readActiveMarkdownSnapshot';
import { resourceId } from '../domain/resourceReferences';

export const markdownImageQueryTool = {
  name: 'markdown_images_v1' as const,
  description: '以 draft_read 授权查询当前活动 Markdown 的受管图片实例，绑定 sessionId/localVersion 的 ID、原始 UTF-16 imageFrom/imageTo（含包装）、resourceId、alt及显示宽度/对齐。逐页核对固定会话/revision/version；冲突、撤权、取消不披露图片。最多262144 UTF-16，每页64项，sourceOffset分页。修改/重置/删除沿 markdown_image_v1；新建/替换原资源须人工选图并确认。',
  input: requests.notes_patch.omit({ patches: true, operationId: true }).extend({ sourceOffset: z.number().int().nonnegative().default(0) }),
  output: z.strictObject({ version: z.literal(1), result: commandRegistry.notes_read!.output,
    images: z.array(z.strictObject({ id: z.string().max(128), imageFrom: z.number().int().nonnegative(), imageTo: z.number().int().nonnegative(), line: z.number().int().positive(),
      resourceId: z.string().length(36).refine(value => resourceId(`mosaicmind-resource:${value}`) !== null), label: z.string().max(512), presentation: imagePresentationV1Schema })).max(64), nextSourceOffset: z.number().int().nonnegative().nullable() }),
};
export async function runMarkdownImageQueryTool(run: (name: 'notes_read', args: unknown, signal?: AbortSignal) => Promise<ApplicationResult>, input: unknown, signal?: AbortSignal) {
  const { sourceOffset, ...snapshot } = markdownImageQueryTool.input.parse(input);
  const { result, source } = await readActiveMarkdownSnapshot(run, snapshot, signal);
  const images = source === null ? [] : queryMarkdownImages(source).filter(item => item.from >= sourceOffset);
  return markdownImageQueryTool.output.parse({ version: 1, result, images: images.slice(0, 64).map(item => ({
    id: `${snapshot.sessionId}:${snapshot.localVersion}:${item.from}`, imageFrom: item.from, imageTo: item.to, line: item.line,
    resourceId: item.resourceId, label: item.label.slice(0, 512), presentation: staticImagePresentation(item.presentation),
  })), nextSourceOffset: images[64]?.from ?? null });
}
export const markdownImageQueryDescriptor = () => ({ name: markdownImageQueryTool.name, description: markdownImageQueryTool.description,
  inputSchema: z.toJSONSchema(markdownImageQueryTool.input), outputSchema: { ...z.toJSONSchema(markdownImageQueryTool.output, { reused: 'ref' }), type: 'object' },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
