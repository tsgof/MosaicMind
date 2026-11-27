import { z } from 'zod';
import type { Nodes } from 'mdast';
import { pinyinDirective, pinyinLimits, validPinyin } from '../domain/markdownPinyin';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { sourceBoundary, type SourcePatch } from './markdownPatch';

export const pinyinPlanSchema = z.strictObject({
  source: z.string().max(262144), from: z.number().int().nonnegative(), to: z.number().int().nonnegative(),
  base: z.string().max(pinyinLimits.base), reading: z.string().max(pinyinLimits.reading),
});

export function planMarkdownPinyin(input: z.input<typeof pinyinPlanSchema>): SourcePatch {
  const { source, from, to, base, reading: raw } = pinyinPlanSchema.parse(input);
  const reading = raw.trim().normalize('NFC');
  if (!validPinyin(base, reading)) throw new Error('请输入汉字和拼音，例如「重阳」与「chóng yáng」。');
  if (to < from || !sourceBoundary(source, from) || !sourceBoundary(source, to)) throw new Error('选区超出原文范围。');
  const expected = source.slice(from, to);
  if (from !== to && expected !== base) throw new Error('只能为选中的汉字添加拼音，不会替换其他选中文字。');
  const insert = `:pinyin[${base}]{reading="${reading}"}`;
  const next = source.slice(0, from) + insert + source.slice(to);
  const original = analyzeMarkdown(source, 'references').ast;
  const derived = analyzeMarkdown(next, 'references').ast;
  // A literal colon in code, raw HTML, math, link targets or another directive is not an annotation.
  function created(node: Nodes, parent?: Nodes): boolean {
    if (node.type === 'textDirective' && node.position?.start.offset === from && node.position.end.offset === from + insert.length &&
        parent && ['paragraph', 'heading', 'tableCell', 'strong', 'emphasis', 'delete', 'cherryInline'].includes(parent.type)) {
      const value = pinyinDirective(node);
      return value?.base === base && value.reading === reading;
    }
    return 'children' in node && node.children.some(child => created(child, node));
  }
  // Do not split a pre-existing directive, inline link, or reference label through its source range.
  function overlaps(node: Nodes): boolean {
    const start = node.position?.start.offset, end = node.position?.end.offset;
    if (start !== undefined && end !== undefined && (from >= end || to <= start)) return false;
    if (['textDirective', 'link', 'linkReference', 'image', 'imageReference', 'definition'].includes(node.type)) return true;
    return 'children' in node && node.children.some(overlaps);
  }
  if (!created(derived) || overlaps(original)) throw new Error('此位置不支持插入拼音；请在普通正文、标题或表格文字中重试。');
  return { from, to, expected, insert };
}
