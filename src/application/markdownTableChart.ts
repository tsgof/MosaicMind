import { z } from 'zod';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';
import { editableTable, queryMarkdownTables } from '../editor/markdownTables';

export const tableChartLabelPattern = /^(?:[\p{L}\p{N}][\p{L}\p{M}\p{N} _().、·-]*)(?![\s\S])/u;

export const chartKindSchema = z.enum(['bar', 'line', 'pie']);
const column = z.number().int().min(0).max(31);
export const tableChartOptionsSchema = z.strictObject({ kind: chartKindSchema, category: column, value: column });
export type TableChartOptions = z.infer<typeof tableChartOptionsSchema>;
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
  const { source, tableFrom, options: { kind, category, value } } = tableChartPlanSchema.parse(input);
  const raw = queryMarkdownTables(source).find(item => item.from === tableFrom);
  if (!raw) throw new Error('找不到该顶层 GFM 表格，请重新选择。');
  const table = editableTable(raw);
  if (category === value || category >= table.align.length || value >= table.align.length)
    throw new Error('请选择不同且有效的类别列和数值列。');
  if (table.rows.length < 2 || table.rows.length > 25) throw new Error('图表支持 1–24 个数据行（不含表头）。');
  const labels = new Set<string>();
  const points = table.rows.slice(1).map((row, index) => {
    const label = row[category]!.normalize('NFC');
    const decimal = row[value]!;
    // Accept plain labels only. No quotes, entities, directives, fences, escapes or Markdown to reinterpret.
    if (label.length > 40 || !tableChartLabelPattern.test(label))
      throw new Error(`第 ${index + 1} 个数据行的类别须为 1–40 字的纯文本，以字母或数字开头。`);
    if (labels.has(label)) throw new Error(`第 ${index + 1} 个数据行的类别重复，请为每行使用不同的类别。`);
    labels.add(label);
    if (!/^[+-]?\d{1,10}(?:\.\d{1,6})?$/u.test(decimal) || Math.abs(Number(decimal)) > 1e9)
      throw new Error(`第 ${index + 1} 个数据行须填写绝对值不超过十亿、最多六位小数的普通数字。`);
    const number = Number(decimal) || 0;
    if (kind === 'pie' && number < 0) throw new Error(`第 ${index + 1} 个数据行含负数，不能生成饼图。`);
    return { label, value: number };
  });
  if (kind === 'pie' && points.every(point => point.value === 0)) throw new Error('饼图至少需要一项大于零。');
  const mermaid = kind === 'pie'
    ? ['pie showData', ...points.map(point => `    "${point.label}" : ${point.value}`)].join('\n')
    : ['xychart', `    x-axis [${points.map(point => `"${point.label}"`).join(', ')}]`,
       `    ${kind} [${points.map(point => point.value).join(', ')}]`].join('\n');

  return { table, mermaid, points };
}

/** Pure preview and insert plan; UI and application tools use the same fixed-source rules. */
export function planTableChart(input: z.input<typeof tableChartPlanSchema>): { preview: TableChartPreview; patch: SourcePatch } {
  const { source } = input;
  const { table, mermaid, points } = tableChartData(input);

  // Insert only at the end of the table's last physical line, leaving the original
  // table, trailing spaces and all subsequent bytes intact (including CRLF).
  const newline = source.indexOf('\n', table.to);
  const insertAt = newline < 0 ? source.length : newline - Number(source[newline - 1] === '\r');
  if (!/^[\t ]*$/u.test(source.slice(table.to, insertAt))) throw new Error('无法安全定位表格末尾，请从源码插入。');
  const eol = (source.slice(insertAt, insertAt + 2) === '\r\n' || newline < 0 && source.includes('\r\n')) ? '\r\n' : '\n';
  const start = insertAt + eol.length * 2;
  const insert = eol.repeat(2) + '```mermaid' + eol + mermaid.replaceAll('\n', eol) + eol + '```' + eol;
  const patch = { from: insertAt, to: insertAt, expected: '', insert };
  validateSourcePatches(source, [patch]);
  const ast = analyzeMarkdown(source.slice(0, insertAt) + insert + source.slice(insertAt), 'references').ast;
  const previous = ast.children.findIndex(node => node.type === 'table' && node.position?.start.offset === table.from && node.position.end.offset === table.to);
  const generated = ast.children[previous + 1];
  if (previous < 0 || generated?.type !== 'code' || generated.lang !== 'mermaid' || generated.position?.start.offset !== start)
    throw new Error('图表无法在该表格后形成独立区块，请从源码插入。');
  return { preview: tableChartPreviewSchema.parse({ mermaid, points, insertAt }), patch };
}
