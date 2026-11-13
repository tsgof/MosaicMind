import { z } from 'zod';
import type { Nodes } from 'mdast';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { defaultImagePresentation, imageDirective, imagePresentationSchema, type ImagePresentation } from '../domain/markdownImagePresentation';
import { resourceId } from '../domain/resourceReferences';
import { validateSourcePatches, type SourcePatch } from '../application/markdownPatch';

export interface MarkdownImage {
  from: number; to: number; line: number; imageFrom: number; imageTo: number;
  resourceId: string; label: string; presentation: ImagePresentation;
}
export const imageActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('set'), presentation: imagePresentationSchema }),
  z.strictObject({ kind: z.literal('reset') }), z.strictObject({ kind: z.literal('delete') }),
]);
export const imagePlanSchema = z.strictObject({ source: z.string().max(262144), imageFrom: z.number().int().nonnegative(), action: imageActionSchema });

/** Exact instance positions, including reference images. Definitions are never
 * edited: two uses of one resource may have independent presentations. */
export function queryMarkdownImages(source: string): MarkdownImage[] {
  if (source.length > 262144) throw new Error('图片调整支持不超过262144个 UTF-16 单元的文档，较大文档请使用源码。');
  const ast = analyzeMarkdown(source, 'references').ast;
  const definitions = new Map<string, string>();
  const collect = (node: Nodes) => {
    if (node.type === 'definition' && !definitions.has(node.identifier.toUpperCase())) definitions.set(node.identifier.toUpperCase(), node.url);
    if ('children' in node) node.children.forEach(collect);
  };
  collect(ast);
  const result: MarkdownImage[] = [];
  const visit = (node: Nodes, parent?: Nodes) => {
    if (node.type === 'image' || node.type === 'imageReference') {
      const id = resourceId(node.type === 'image' ? node.url : definitions.get(node.identifier.toUpperCase()) ?? '');
      const presentation = parent ? imageDirective(parent) : null, target = presentation ? parent! : node;
      if (id && target.position && node.position) result.push({ from: target.position.start.offset!, to: target.position.end.offset!, line: target.position.start.line,
        imageFrom: node.position.start.offset!, imageTo: node.position.end.offset!, resourceId: id, label: node.alt ?? '', presentation: presentation ?? defaultImagePresentation });
      return;
    }
    // Preserve unknown directives and front matter without interpreting contents.
    if ((node.type === 'textDirective' && !imageDirective(node)) || node.type === 'leafDirective' || (node.type === 'containerDirective' && !node.data?.hName)) return;
    if ('children' in node) node.children.forEach(child => visit(child, node));
  };
  visit(ast); return result;
}
export function planMarkdownImage(input: z.infer<typeof imagePlanSchema>): SourcePatch[] {
  const { source, imageFrom, action } = imagePlanSchema.parse(input);
  const image = queryMarkdownImages(source).find(item => item.from === imageFrom);
  if (!image) throw new Error('受管图片起点无效或原文已改变，请重新读取当前会话。');
  const original = source.slice(image.imageFrom, image.imageTo);
  const presentation = action.kind === 'set' ? action.presentation : defaultImagePresentation;
  const insert = action.kind === 'delete' ? '' : !presentation.width && presentation.align === 'inline' ? original
    : `:image[${original}]{${presentation.width ? `width="${presentation.width}" ` : ''}align="${presentation.align}"}`;
  const patch = { from: image.from, to: image.to, expected: source.slice(image.from, image.to), insert };
  if (patch.expected === insert) throw new Error('图片设置未改变。');
  validateSourcePatches(source, [patch]);
  if (source.length - patch.expected.length + insert.length > 262144) throw new Error('调整后原文超出图片编辑预算。');
  // Verify parser boundaries after wrapping, including nested/escaped labels.
  if (action.kind !== 'delete') {
    const next = source.slice(0, patch.from) + insert + source.slice(patch.to);
    const target = queryMarkdownImages(next).find(item => item.from === image.from);
    if (!target || target.to !== image.from + insert.length || target.resourceId !== image.resourceId || JSON.stringify(target.presentation) !== JSON.stringify(presentation)) throw new Error('当前图片语法不能安全调整，请使用源码。');
  }
  return [patch];
}
