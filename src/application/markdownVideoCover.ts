import { z } from 'zod';
import type { Nodes, Root } from 'mdast';
import { literalMediaTitleOffset, markdownVideoTitle, mimeFromMarkdownMediaTitle, posterUriFromMarkdownMediaTitle } from '../domain/markdownMedia';
import { resourceId } from '../domain/resourceIdentity';
import { queryMarkdownImages } from '../editor/markdownImages';
import { exportTargets } from '../services/markdownExportSource';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { readManagedImage, trackResourceAccess } from '../services/resourceResolver';
import { validateSourcePatches } from './markdownPatch';

const offset = z.number().int().nonnegative();
const id = z.string().refine(value => resourceId(`mosaicmind-resource:${value}`) === value);
export const videoCoverPlanSchema = z.strictObject({ source: z.string().max(262144), videoFrom: offset, posterId: id.nullable() });
export const videoCoverTargetSchema = z.strictObject({ videoFrom: offset, videoId: id, posterId: id.nullable() });
export const videoCoverCandidateSchema = z.strictObject({ resourceId: id, label: z.string(), imageFrom: offset });

export function videoCoverTargets(source: string, ast: Root = analyzeMarkdown(source, 'references').ast,
  targets = exportTargets(ast, source).targets) {
  z.string().max(262144).parse(source);
  const destinations = targets.filter(target => target.kind === 'link').sort((a, b) => a.start - b.start);
  let index = 0;
  const result: (z.infer<typeof videoCoverTargetSchema> & { from: number; to: number })[] = [];
  function visit(node: Nodes) {
    if (node.type === 'link' && node.title && mimeFromMarkdownMediaTitle(node.title) === 'video/mp4') {
      const videoId = resourceId(node.url), videoFrom = node.position?.start.offset, end = node.position?.end.offset;
      if (videoId && videoFrom !== undefined && end !== undefined) {
        // Use only the AST-confirmed destination in this link, not a Markdown-looking string in its label.
        const raw = source.slice(videoFrom, end);
        while (destinations[index] && destinations[index]!.start < videoFrom) index++;
        const target = destinations[index];
        const at = target && target.end < end && target.url === node.url
          ? literalMediaTitleOffset(raw, target.end - videoFrom, node.title) : null;
        if (at !== undefined && at !== null) result.push({ videoFrom, videoId,
          posterId: resourceId(posterUriFromMarkdownMediaTitle(node.title) ?? ''), from: videoFrom + at, to: videoFrom + at + node.title.length });
      }
    }
    if ('children' in node) node.children.forEach(visit);
  }
  visit(ast);
  return result;
}

export function queryMarkdownVideoCovers(source: string) {
  const videos = videoCoverTargets(source).map(({ videoFrom, videoId, posterId }) => ({ videoFrom, videoId, posterId }));
  const images = new Map<string, z.infer<typeof videoCoverCandidateSchema>>();
  if (videos.length) for (const image of queryMarkdownImages(source)) if (!images.has(image.resourceId)) images.set(image.resourceId, {
    resourceId: image.resourceId, label: image.label.slice(0, 256) || '未命名图片', imageFrom: image.from,
  });
  return { videos, images: [...images.values()] };
}

export function planMarkdownVideoCover(input: z.infer<typeof videoCoverPlanSchema>) {
  const { source, videoFrom, posterId } = videoCoverPlanSchema.parse(input);
  const target = videoCoverTargets(source).find(video => video.videoFrom === videoFrom);
  if (!target || target.posterId === posterId) throw new Error('找不到可编辑的视频，或封面未改变。');
  if (posterId && !queryMarkdownImages(source).some(image => image.resourceId === posterId)) throw new Error('只能选择当前正文中的受管图片。');
  const { from, to } = target;
  const patch = { from, to, expected: source.slice(from, to), insert: markdownVideoTitle(posterId) };
  validateSourcePatches(source, [patch]);
  return [patch];
}

/** Reuse native document/image authorization. The bytes never leave the host. */
export async function verifyMarkdownVideoCover(noteId: string, posterId: string) {
  const image = await trackResourceAccess(readManagedImage(noteId, posterId));
  if (!['image/png', 'image/jpeg'].includes(image.mime) || !image.bytes.length || image.bytes.length > 8 * 1024 * 1024)
    throw new Error('封面必须是当前文档已授权的 PNG 或 JPEG。');
}
