import { z } from 'zod';
import type { Node, Parent } from 'unist';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { sourceBoundary, type SourcePatch } from '../application/markdownPatch';

export const tableSizeGridLimit = 9;
const dimension = z.number().int().min(1).max(tableSizeGridLimit);
export const tableSizePlanSchema = z.strictObject({
  source: z.string().max(262144),
  anchor: z.number().int().nonnegative(),
  head: z.number().int().nonnegative(),
  columns: dimension,
  dataRows: dimension,
  eol: z.enum(['lf', 'crlf']),
});
export type TableSizePlan = z.infer<typeof tableSizePlanSchema>;

/** Cherry's Header/Sample grid template; only insert bytes, never move selected text. */
export function planMarkdownTableSize(input: TableSizePlan): SourcePatch {
  const { source, anchor, head, columns, dataRows, eol } = tableSizePlanSchema.parse(input);
  if (!sourceBoundary(source, anchor) || !sourceBoundary(source, head)) throw new Error('表格插入位置无效。');
  const from = Math.max(source.startsWith('\ufeff') ? 1 : 0, anchor, head);
  const leadingBom = source.startsWith('\ufeff') ? 1 : 0;
  const ast = analyzeMarkdown(source.slice(leadingBom), 'references').ast;
  const matter = ast.children[0];
  if (matter?.type === 'frontMatter' && from < matter.position.end.offset! + leadingBom)
    throw new Error('请在文档元数据之后插入表格。');
  const unsafe = (node: Node, depth = 0): boolean => {
    const start = node.position?.start.offset,
      end = node.position?.end.offset;
    if (start === undefined || end === undefined || from <= start + leadingBom || from >= end + leadingBom)
      return false;
    if ((depth === 0 && !['paragraph', 'heading'].includes(node.type)) || (depth > 0 && node.type !== 'text'))
      return true;
    return 'children' in node && (node as Parent).children.some((child) => unsafe(child, depth + 1));
  };
  if (ast.children.some((node) => unsafe(node)))
    throw new Error('请在普通正文或块边界插入表格，不拆开链接、格式或现有块。');
  const breakText = eol === 'crlf' ? '\r\n' : '\n';
  const names = ' Header |'.repeat(columns),
    delimiter = ' ------ |'.repeat(columns),
    sample = ' Sample |'.repeat(columns);
  const body = Array.from({ length: dataRows }, () => `|${sample}`);
  const insert = ['', '', `|${names}`, `|${delimiter}`, ...body, '', ''].join(breakText);
  const combined = source.slice(0, from) + insert + source.slice(from);
  if (combined.length > 262144) throw new Error('插入后超过可视表格的文档容量。');
  const tableStart = from + breakText.length * 2;
  const table = analyzeMarkdown(combined, 'references').ast.children.find(
    (node) => node.position?.start.offset === tableStart,
  );
  if (table?.type !== 'table' || table.children.length !== dataRows + 1 || table.align?.length !== columns)
    throw new Error('此处不能插入顶层 GFM 表格，请把光标移到正文或块边界。');
  return { from, to: from, expected: '', insert };
}
