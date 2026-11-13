import { z } from 'zod';
import { sourceBoundary, type SourcePatch } from '../application/markdownPatch';
import { convertRichPaste, richPasteLimit } from './richPasteConversion';

export const richPastePlanSchema = z.strictObject({
  source: z.string().max(262144),
  from: z.number().int().nonnegative(),
  to: z.number().int().nonnegative(),
  html: z.string().min(1).max(richPasteLimit),
  eol: z.enum(['lf', 'crlf']),
});
export type RichPastePlan = z.infer<typeof richPastePlanSchema>;
/** Fixed source coordinates; never serialize or relocate surrounding Markdown. */
export function planRichPaste(input: RichPastePlan): { patches: SourcePatch[]; warnings: string[] } {
  const parsed = richPastePlanSchema.safeParse(input);
  if (!parsed.success) throw Error('富内容或原文超过容量限制，或选区无效；请缩小范围或使用 Ctrl+Shift+V 粘贴纯文本。');
  const plan = parsed.data;
  if (plan.from > plan.to || !sourceBoundary(plan.source, plan.from) || !sourceBoundary(plan.source, plan.to)) throw Error('粘贴选区无效，请重新选择。');
  const converted = convertRichPaste(plan.html);
  const eol = plan.eol === 'crlf' ? '\r\n' : '\n';
  const before = plan.source.slice(0, plan.from), after = plan.source.slice(plan.to);
  const block = /<(?:p|div|h[1-6]|ul|ol|li|table|blockquote|pre|hr)\b/i.test(plan.html);
  const separate = (text: string, end: boolean) => {
    if (!text) return '';
    const breaks = end ? /(?:\r?\n)*$/.exec(text)![0] : /^(?:\r?\n)*/.exec(text)![0];
    const count = (breaks.match(/\n/g) ?? []).length;
    return eol.repeat(Math.max(0, 2 - count));
  };
  const insert = (block ? separate(before, true) : '') + converted.markdown.replace(/\n/g, eol) + (block ? separate(after, false) : '');
  if (insert.length > 262144) throw Error('转换结果超出粘贴预算，请缩小范围。');
  return { patches: [{ from: plan.from, to: plan.to, expected: plan.source.slice(plan.from, plan.to), insert }], warnings: converted.warnings };
}
