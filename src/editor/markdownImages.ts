import { z } from 'zod';
import type { Definition, Nodes } from 'mdast';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { defaultImagePresentation, imageDirective, imagePresentationSchema, imagePresentationV1Schema, type ImagePresentation } from '../domain/markdownImagePresentation';
import type { ResourceReceipt } from '../domain/documentResources';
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
export const imagePlanV1Schema = imagePlanSchema.extend({ action: z.discriminatedUnion('kind', [
  imageActionSchema.options[0].extend({ presentation: imagePresentationV1Schema }), ...imageActionSchema.options.slice(1),
]) });

/** Exact instance positions, including reference images. Definitions are never
 * edited: two uses of one resource may have independent presentations. */
function inspectMarkdownImages(source: string): (MarkdownImage & { title: string | null })[] {
  if (source.length > 262144) throw new Error('图片调整支持不超过262144个 UTF-16 单元的文档，较大文档请使用源码。');
  const ast = analyzeMarkdown(source, 'references').ast;
  const definitions = new Map<string, Definition>();
  const collect = (node: Nodes) => {
    if (node.type === 'definition' && !definitions.has(node.identifier.toUpperCase())) definitions.set(node.identifier.toUpperCase(), node);
    if ('children' in node) node.children.forEach(collect);
  };
  collect(ast);
  const result: ReturnType<typeof inspectMarkdownImages> = [];
  const visit = (node: Nodes, parent?: Nodes) => {
    if (node.type === 'image' || node.type === 'imageReference') {
      const destination = node.type === 'image' ? node : definitions.get(node.identifier.toUpperCase());
      const id = resourceId(destination?.url ?? '');
      const presentation = parent ? imageDirective(parent) : null, target = presentation ? parent! : node;
      if (id && target.position && node.position) result.push({ from: target.position.start.offset!, to: target.position.end.offset!, line: target.position.start.line,
        imageFrom: node.position.start.offset!, imageTo: node.position.end.offset!, resourceId: id, label: node.alt ?? '', title: destination?.title ?? null, presentation: presentation ?? defaultImagePresentation });
      return;
    }
    // Preserve unknown directives and front matter without interpreting contents.
    if ((node.type === 'textDirective' && !imageDirective(node)) || node.type === 'leafDirective' || (node.type === 'containerDirective' && !node.data?.hName)) return;
    if ('children' in node) node.children.forEach(child => visit(child, node));
  };
  visit(ast); return result;
}
export function queryMarkdownImages(source: string): MarkdownImage[] {
  return inspectMarkdownImages(source).map(({ from, to, line, imageFrom, imageTo, resourceId, label, presentation }) =>
    ({ from, to, line, imageFrom, imageTo, resourceId, label, presentation }));
}

export interface MarkdownImageReplacement {
  readonly source: string;
  readonly noteId: string;
  readonly sessionId: string;
  readonly localVersion: number;
  readonly imageFrom: number;
}

/** The host supplies a verified receipt, never a user/model-provided path or bare ID. */
export function planMarkdownImageReplacement(target: MarkdownImageReplacement, receipt: ResourceReceipt): SourcePatch[] {
  const url = `mosaicmind-resource:${receipt.id}`;
  if (receipt.noteId !== target.noteId || !receipt.image || !resourceId(url)) throw new Error('新图片不属于当前文档或未通过资源核实。');
  const { source } = target;
  const image = inspectMarkdownImages(source).find(item => item.from === target.imageFrom);
  if (!image || image.resourceId === receipt.id) throw new Error('请选择有效的图片引用和不同的受管图片。');
  // Preserve decoded alt/title, including punctuation, ampersands and line breaks.
  // Only the inner image changes; leave the directive, whitespace and shared definitions as written.
  const encode = (text: string) => text.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e\r\n\t]/gu, character => `&#${character.codePointAt(0)};`);
  const insert = `![${encode(image.label)}](${url}${image.title === null ? '' : ` "${encode(image.title)}"`})`;
  const patch = { from: image.imageFrom, to: image.imageTo, expected: source.slice(image.imageFrom, image.imageTo), insert };
  validateSourcePatches(source, [patch]);
  const next = inspectMarkdownImages(source.slice(0, patch.from) + insert + source.slice(patch.to)).find(item => item.from === image.from);
  if (!next || next.imageFrom !== patch.from || next.imageTo !== patch.from + insert.length ||
    next.to !== image.to + insert.length - patch.expected.length || next.resourceId !== receipt.id || next.label !== image.label ||
    next.title !== image.title || JSON.stringify(next.presentation) !== JSON.stringify(image.presentation)) {
    throw new Error('当前图片语法不能安全替换，请使用源码。');
  }
  return [patch];
}

export function planMarkdownImage(input: z.infer<typeof imagePlanSchema>): SourcePatch[] {
  const { source, imageFrom, action } = imagePlanSchema.parse(input);
  const image = queryMarkdownImages(source).find(item => item.from === imageFrom);
  if (!image) throw new Error('受管图片起点无效或原文已改变，请重新读取当前会话。');
  return planImagePresentation(source, image, action);
}

export function planImagePresentation(source: string, image: MarkdownImage, action: z.infer<typeof imageActionSchema>): SourcePatch[] {
  const original = source.slice(image.imageFrom, image.imageTo);
  const requested = action.kind === 'set' ? action.presentation : defaultImagePresentation;
  const decoration = 'decoration' in requested ? requested.decoration : image.presentation.decoration;
  const presentation = { width: requested.width, align: requested.align, ...(decoration ? { decoration } : {}) };
  const insert = action.kind === 'delete' ? '' : !presentation.width && presentation.align === 'inline' && !decoration ? original
    : `:image[${original}]{${presentation.width ? `width="${presentation.width}" ` : ''}align="${presentation.align}"${decoration ? ` decoration="${decoration}"` : ''}}`;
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
