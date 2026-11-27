import { findTableLayout } from '../editor/refreshMarkdownTableLayout';
import { z } from 'zod';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';
import { chartData, tableChartOptionsSchema } from '../domain/markdownTableChartData';
import { linkedChartLimitMessage, linkedChartSourceLimit, linkedChartSpec, linkedTableChartLanguage } from '../domain/markdownLinkedTableChart';
import { editableTable, queryMarkdownTables } from '../editor/markdownTables';

export { chartKindSchema, tableChartLabelPattern, type TableChartOptions } from '../domain/markdownTableChartData';

export const tableChartSelectionSchema = z.strictObject({ tableFrom: z.number().int().nonnegative(), options: tableChartOptionsSchema });
export const tableChartPlanSchema = tableChartSelectionSchema.extend({ source: z.string().max(262144) });
export const tableChartPreviewSchema = z.strictObject({
  mermaid: z.string().max(4096),
  points: z.array(z.strictObject({ label: z.string().max(40), value: z.number() })).min(1).max(24),
  insertAt: z.number().int().nonnegative(),
});
export type TableChartPreview = z.infer<typeof tableChartPreviewSchema>;

/** Chart data rules are shared by insertion and explicit replacement. */
export function tableChartData(input: z.input<typeof tableChartPlanSchema>) {
  const { source, tableFrom, options } = tableChartPlanSchema.parse(input);
  const raw = queryMarkdownTables(source).find(item => item.from === tableFrom);
  if (!raw) throw new Error('找不到该顶层 GFM 表格，请重新选择。');
  const table = editableTable(raw);
  return { table, ...chartData(table.rows, table.align.length, options) };
}

/** Pure preview and insert plan; UI and application tools use the same fixed-source rules. */
export function planTableChart(input: z.input<typeof tableChartPlanSchema>, mode: 'snapshot' | 'linked' = 'snapshot'): { preview: TableChartPreview; patch: SourcePatch } {
  const { source } = input;
  const { table, mermaid, points } = tableChartData(input);

  const language = mode === 'linked' ? linkedTableChartLanguage : 'mermaid';
  const body = mode === 'linked' ? JSON.stringify(linkedChartSpec(table.rows[0]!, input.options)) : mermaid;
  const patch = planTableChartFence(source, table, language, body, mode === 'linked');
  return { preview: tableChartPreviewSchema.parse({ mermaid, points, insertAt: patch.from }), patch };
}

export function planTableChartFence(source: string, table: { from: number; to: number }, language: string, body: string, bounded: boolean): SourcePatch {
  // Insert only at the end of the table's last physical line, leaving the original
  // table, trailing spaces and all subsequent bytes intact (including CRLF).
  const markerEnd = findTableLayout(source, table.from)?.marker?.position?.end.offset;
  const anchor = markerEnd ?? table.to;
  const newline = source.indexOf('\n', anchor);
  const insertAt = newline < 0 ? source.length : newline - Number(source[newline - 1] === '\r');
  if (!/^[\t ]*$/u.test(source.slice(anchor, insertAt))) throw new Error('无法安全定位表格末尾，请从源码插入。');
  const eol = (source.slice(insertAt, insertAt + 2) === '\r\n' || newline < 0 && source.includes('\r\n')) ? '\r\n' : '\n';
  const start = insertAt + eol.length * 2;
  const insert = eol.repeat(2) + '```' + language + eol + body.replaceAll('\n', eol) + eol + '```' + eol;
  if (bounded && source.length + insert.length > linkedChartSourceLimit) throw new Error(linkedChartLimitMessage);
  const patch = { from: insertAt, to: insertAt, expected: '', insert };
  validateSourcePatches(source, [patch]);
  const ast = analyzeMarkdown(source.slice(0, insertAt) + insert + source.slice(insertAt), 'references').ast;
  const previous = ast.children.findIndex(node => node.type === 'table' && node.position?.start.offset === table.from && node.position.end.offset === table.to);
  const generated = ast.children[previous + (markerEnd === undefined ? 1 : 2)];
  if (previous < 0 || generated?.type !== 'code' || generated.lang !== language || generated.value.replaceAll('\r\n', '\n') !== body || generated.position?.start.offset !== start)
    throw new Error('图表无法在该表格后形成独立区块，请从源码插入。');
  return patch;
}
