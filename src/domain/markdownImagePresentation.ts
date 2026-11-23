import { z } from 'zod';
import type { Nodes } from 'mdast';

export const imageWidthSchema = z.string().regex(/^(?:[1-9]\d{0,3}px|(?:[1-9]|[1-9]\d|100)%)$/).refine(value => !value.endsWith('px') || parseInt(value) <= 4096);
const regularImageAlign = z.enum(['inline', 'left', 'center', 'right']);
export const imagePresentationV1Schema = z.strictObject({ width: imageWidthSchema.nullable(), align: regularImageAlign });
export const imagePresentationSchema = imagePresentationV1Schema.extend({ align: regularImageAlign.or(z.enum(['float-left', 'float-right'])) });
export type ImagePresentation = z.infer<typeof imagePresentationSchema>;
export const defaultImagePresentation: ImagePresentation = { width: null, align: 'inline' };

/** remark-directive 4.0.0 (MIT) owns escaping and nesting. Only this narrow
 * presentation wrapper is interpreted; the original image stays intact. */
export function imageDirective(node: Nodes): ImagePresentation | null {
  if (node.type !== 'textDirective' || node.name !== 'image' || node.children.length !== 1 || !['image', 'imageReference'].includes(node.children[0]!.type)) return null;
  const attributes = node.attributes ?? {};
  if (Object.keys(attributes).some(key => key !== 'width' && key !== 'align')) return null;
  const parsed = imagePresentationSchema.safeParse({ width: attributes.width ?? null, align: attributes.align ?? 'inline' });
  return parsed.success ? parsed.data : null;
}
export function imageFloatSide(align: ImagePresentation['align']) {
  return align === 'float-left' ? 'left' : align === 'float-right' ? 'right' : undefined;
}

export function staticImagePresentation(value: ImagePresentation): z.infer<typeof imagePresentationV1Schema> {
  const align = value.align === 'float-left' ? 'left' : value.align === 'float-right' ? 'right' : value.align;
  return { width: value.width, align };
}

export function imagePresentationStyle(value: ImagePresentation): Record<string, string> {
  const parsed = imagePresentationSchema.safeParse(value);
  if (!parsed.success) return {};
  const { width, align } = staticImagePresentation(parsed.data);
  return { ...(width ? { width } : align === 'inline' ? {} : { width: 'fit-content' }), ...(align === 'inline' ? { display: 'inline-block', verticalAlign: 'middle' } : {
    display: 'block', marginLeft: align === 'left' ? '0' : 'auto', marginRight: align === 'right' ? '0' : 'auto',
  }), maxWidth: '100%' };
}
