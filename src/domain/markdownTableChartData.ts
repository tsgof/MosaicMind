import { z } from 'zod';

export const tableChartLabelPattern = /^(?:[\p{L}\p{N}][\p{L}\p{M}\p{N} _().、·-]*)(?![\s\S])/u;

export const chartKindSchema = z.enum(['bar', 'line', 'pie']);
const column = z.number().int().min(0).max(31);
export const tableChartOptionsSchema = z.strictObject({ kind: chartKindSchema, category: column, value: column });
export type TableChartOptions = z.infer<typeof tableChartOptionsSchema>;

export function chartData(rows: readonly (readonly string[])[], columns: number, { kind, category, value }: TableChartOptions) {
  if (category === value || category >= columns || value >= columns)
    throw new Error('请选择不同且有效的类别列和数值列。');
  if (rows.length < 2 || rows.length > 25) throw new Error('图表支持 1–24 个数据行（不含表头）。');
  const labels = new Set<string>();
  const points = rows.slice(1).map((row, index) => {
    const label = (row[category] ?? '').normalize('NFC');
    const decimal = row[value] ?? '';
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

  return { mermaid, points };
}
