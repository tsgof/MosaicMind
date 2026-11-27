import { z } from 'zod';
import type { Nodes } from 'mdast';
import { formulaTemplate } from '../domain/markdownFormulaTemplates';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { markdownFormulaSources } from '../services/markdownFormulaSource';
import { sourceBoundary, type SourcePatch } from './markdownPatch';

export const formulaTemplatePlanSchema = z.strictObject({
  source: z.string().max(262144), anchor: z.number().int().nonnegative(), head: z.number().int().nonnegative(),
  templateId: z.string().max(64), eol: z.enum(['lf', 'crlf']),
});

export function planMarkdownFormulaTemplate(input: z.infer<typeof formulaTemplatePlanSchema>) {
  const { source, anchor, head, templateId, eol } = formulaTemplatePlanSchema.parse(input);
  const item = formulaTemplate(templateId);
  if (!item || !sourceBoundary(source, anchor) || !sourceBoundary(source, head)) throw new Error('公式模板或选区不可用。');
  const { block } = item;
  const bom = Number(source.startsWith('\ufeff'));
  const from = Math.max(bom, anchor, head), start = Math.max(bom, Math.min(anchor, head));
  const raw = source.slice(bom);
  const before = analyzeMarkdown(raw, 'references').ast;
  const unavailable = '请在普通正文或块边界插入公式，不拆开现有公式、链接或代码。';
  function unsafe(node: Nodes, depth = 0): boolean {
    const left = node.position?.start.offset, right = node.position?.end.offset;
    if (left === undefined || right === undefined) return false;
    const crosses = start < right + bom && from > left + bom;
    if (node.type === 'frontMatter' && start < right + bom) return true;
    if (!crosses) return false;
    if (['inlineMath', 'math', 'inlineCode', 'code', 'html', 'link', 'linkReference', 'image', 'imageReference'].includes(node.type)) return true;
    if (block && (depth === 0 ? node.type !== 'paragraph' : node.type !== 'text') &&
        from > left + bom && from < right + bom) return true;
    return 'children' in node && node.children.some(child => unsafe(child, depth + 1));
  }
  if (before.children.some(node => unsafe(node))) throw new Error(unavailable);
  const newline = eol === 'crlf' ? '\r\n' : '\n';
  const latex = item.latex.replaceAll('\n', newline);
  const prefix = item.block ? `${from > bom ? newline.repeat(2) : ''}$$${newline}` : (from > bom && !/\s/u.test(source[from - 1]!) ? ' $' : '$');
  const suffix = item.block ? `${newline}$$${from < source.length ? newline.repeat(2) : ''}` : `$${from < source.length && !/\s/u.test(source[from]!) ? ' ' : ''}`;
  const insert = prefix + latex + suffix;
  if (source.length + insert.length > 262144) throw new Error('插入后超过公式模板的文档容量。');
  const next = source.slice(bom, from) + insert + source.slice(from);
  const after = analyzeMarkdown(next, 'references').ast;
  const expected = from - bom + prefix.indexOf('$');
  const formulas = markdownFormulaSources(after, next);
  const match = formulas.get(expected);
  if (!match || match.displayMode !== item.block || match.latex.replaceAll('\r\n', '\n') !== item.latex) throw new Error(unavailable);
  for (const original of markdownFormulaSources(before, raw).values()) {
    const retained = formulas.get(original.from + (original.from >= from - bom ? insert.length : 0));
    if (!retained || original.displayMode !== retained.displayMode || original.latex !== retained.latex) throw new Error(unavailable);
  }
  const patch: SourcePatch = { from, to: from, expected: '', insert };
  return { patch, caretFromInsertion: prefix.replaceAll('\r\n', '\n').length,
    selectionEndFromInsertion: prefix.replaceAll('\r\n', '\n').length + item.latex.length };
}
