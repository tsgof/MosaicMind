import { z } from 'zod';

export const matrixChartKinds = ['radar', 'heatmap'] as const;
export const matrixChartLanguages = { radar: 'table-radar', heatmap: 'table-heatmap' } as const;
export const matrixChartLabels = { radar: '雷达图', heatmap: '热力图' } as const;
export function matrixChartKind(language: string | null | undefined) {
  return matrixChartKinds.find(kind => matrixChartLanguages[kind] === language);
}
const kindSchema = z.enum(matrixChartKinds);
const name = z.string().min(1).max(128).refine(value => value.trim() === value && !/[\p{Cc}\p{Cf}]/u.test(value));
const value = z.number().min(-1e9).max(1e9);
export const matrixChartSpec = z.strictObject({ version: z.literal(1), category: name, dimensions: z.array(name).min(1).max(12) });
const matrixChartDataSchema = z.strictObject({ kind: kindSchema, dimensions: z.array(name).min(1).max(12),
  rows: z.array(z.strictObject({ name, values: z.array(value).min(1).max(12) })).min(1).max(24),
}).superRefine((data, ctx) => {
  if (data.rows.some(row => row.values.length !== data.dimensions.length) || new Set(data.dimensions).size !== data.dimensions.length ||
      new Set(data.rows.map(row => row.name)).size !== data.rows.length ||
      data.kind === 'radar' && (data.dimensions.length < 3 || data.dimensions.length > 8 || data.rows.some(row => row.values.some(n => n < 0))))
    ctx.addIssue({ code: 'custom', message: '无效的联动图表数据。' });
});
export type MatrixChartKind = z.infer<typeof kindSchema>;
export type MatrixChartData = z.infer<typeof matrixChartDataSchema>;
export function readMatrixChartData(payload: string) {
  if (payload.length > 24576) return undefined;
  try { return matrixChartDataSchema.parse(JSON.parse(payload)); } catch { return undefined; }
}
export function deriveMatrixChart(kind: MatrixChartKind, rows: readonly (readonly string[])[], config: unknown): MatrixChartData {
  const result = matrixChartSpec.safeParse(config);
  if (!result.success) throw new Error('请选择非空表头，热力图最多支持 12 个数值列。');
  const { category, dimensions } = result.data;
  if (kind === 'radar' && (dimensions.length < 3 || dimensions.length > 8)) throw new Error('雷达图需要 3–8 个数值列。');
  if (new Set([category, ...dimensions]).size !== dimensions.length + 1) throw new Error('对象列和数值列必须分别使用不同的表头。');
  const headers = rows[0] ?? [];
  const columns = [category, ...dimensions].map(header => {
    const col = headers.indexOf(header);
    if (col < 0 || col > 31 || col !== headers.lastIndexOf(header)) throw new Error(`找不到唯一表头「${header}」。`);
    return col;
  });
  if (rows.length < 2 || rows.length > 25) throw new Error('图表支持 1–24 个数据行。');
  const labels = new Set<string>();
  const data = rows.slice(1).map((row, i) => {
    const label = (row[columns[0]!] ?? '').normalize('NFC');
    if (!name.safeParse(label).success || labels.has(label)) throw new Error(`第 ${i + 1} 行「${category}」须有非空且唯一的名称。`);
    labels.add(label);
    const values = columns.slice(1).map((col, j) => {
      const raw = row[col] ?? '', n = Number(raw);
      if (!/^[+-]?\d{1,10}(?:\.\d{1,6})?$/u.test(raw) || Math.abs(n) > 1e9 || kind === 'radar' && n < 0)
        throw new Error(`第 ${i + 1} 行「${dimensions[j]}」不是有效的${kind === 'radar' ? '非负' : ''}数值。`);
      return n || 0;
    });
    return { name: label, values };
  });
  return { kind, dimensions, rows: data };
}
export function matrixChartText(data: MatrixChartData) {
  return [matrixChartLabels[data.kind], data.dimensions.join(' · '), ...data.rows.map(row => `${row.name}：${row.values.join(' · ')}`)].join('\n');
}
