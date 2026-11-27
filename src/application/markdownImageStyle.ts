import { z } from 'zod';
import { imageAlignmentSchema, imageDecorations, imageDecorationSchema } from '../domain/markdownImagePresentation';
import { imagePlanSchema, planImagePresentation, queryMarkdownImages } from '../editor/markdownImages';

export const imageStyleActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('decoration'), name: imageDecorationSchema, enabled: z.boolean() }),
  z.strictObject({ kind: z.literal('align'), align: imageAlignmentSchema }),
]);
export type ImageStyleAction = z.infer<typeof imageStyleActionSchema>;
export const imageStylePlanSchema = imagePlanSchema.extend({ action: imageStyleActionSchema });

export function planMarkdownImageStyle(input: z.infer<typeof imageStylePlanSchema>) {
  const { source, imageFrom, action } = imageStylePlanSchema.parse(input);
  const image = queryMarkdownImages(source).find(item => item.from === imageFrom);
  if (!image) throw new Error('当前图片引用无法定位，请等待预览更新。');
  const { width, align, decoration } = image.presentation;
  const next = action.kind === 'align' ? decoration : imageDecorations.filter(flag => flag === action.name
    ? action.enabled : decoration?.split(' ').includes(flag)).join(' ') || undefined;
  const nextAlign = action.kind === 'align' ? action.align : align;
  if (nextAlign === align && next === decoration) throw new Error('图片样式未改变。');
  const presentation = { width, align: nextAlign, decoration: next };
  return { presentation, patches: planImagePresentation(source, image, { kind: 'set', presentation }) };
}
