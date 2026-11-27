import { z } from 'zod';
import { resourceId } from './resourceIdentity';

export const mapChartLanguage = 'table-map';
const name = z.string().min(1).max(128).refine(value => value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value));
const managedUri = z.string().refine(value => resourceId(value) !== null, '地图须引用本笔记已导入的附件。');
export const mapChartSpec = z.strictObject({ version: z.literal(1), category: name, value: name, map: managedUri });
const mapChartDataSchema = z.strictObject({ map: managedUri,
  rows: z.array(z.strictObject({ name, value: z.number().min(-1e9).max(1e9) })).min(1).max(500),
});
export type MapChartData = z.infer<typeof mapChartDataSchema>;
export function readMapChartData(payload: string) {
  if (payload.length > 80_000) return undefined;
  try { return mapChartDataSchema.parse(JSON.parse(payload)); } catch { return undefined; }
}

export function deriveMapChart(rows: readonly (readonly string[])[], config: unknown): MapChartData {
  const parsed = mapChartSpec.safeParse(config);
  if (!parsed.success) throw new Error('地图需要有效的区域列、数值列和本笔记的受管 GeoJSON。');
  const { category, value, map } = parsed.data;
  if (category === value) throw new Error('区域和数值必须使用不同的列。');
  const headers = rows[0] ?? [];
  const [categoryCol, valueCol] = [category, value].map(header => {
    const index = headers.indexOf(header);
    if (index < 0 || index > 31 || index !== headers.lastIndexOf(header)) throw new Error(`找不到唯一表头「${header}」。`);
    return index;
  });
  if (rows.length < 2 || rows.length > 501) throw new Error('地图支持 1–500 个数据行。');
  const seen = new Set<string>();
  return { map, rows: rows.slice(1).map((row, i) => {
    const label = row[categoryCol!] ?? '', numeric = row[valueCol!] ?? '';
    if (!name.safeParse(label).success || seen.has(label)) throw new Error(`第 ${i + 1} 行「${category}」须填写唯一的区域名。`);
    if (!/^[+-]?\d{1,10}(?:\.\d{1,6})?$/u.test(numeric) || Math.abs(Number(numeric)) > 1e9)
      throw new Error(`第 ${i + 1} 行「${value}」不是有效数值。`);
    seen.add(label);
    return { name: label, value: Number(numeric) || 0 };
  }) };
}
export function mapChartText(data: MapChartData) {
  return ['地图', ...data.rows.map(row => `${row.name}：${row.value}`)].join('\n');
}
