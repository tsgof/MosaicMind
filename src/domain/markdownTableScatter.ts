import { z } from 'zod';
import { tableChartLabelPattern } from './markdownTableChartData';

export const scatterLanguage = 'table-scatter';
const header = z.string().min(1).max(128);
export const scatterSpecSchema = z.strictObject({ version: z.literal(1), x: header, y: header, size: header.optional(), group: header.optional() });
export const scatterDataSchema = z.strictObject({
  x: header, y: header,
  points: z.array(z.strictObject({ x: z.number(), y: z.number(), size: z.number().nonnegative().optional(), group: z.string().max(40).optional() })).min(1).max(24),
});
export type ScatterData = z.infer<typeof scatterDataSchema>;
export function readScatterData(value: string) {
  if (value.length > 8192) return undefined;
  try { return scatterDataSchema.parse(JSON.parse(value)); } catch { return undefined; }
}

export function scatterData(rows: readonly (readonly string[])[], config: unknown): ScatterData {
  const spec = scatterSpecSchema.parse(config);
  const headers = rows[0] ?? [];
  const fields = [spec.x, spec.y, spec.size, spec.group];
  if (new Set(fields.filter(value => value !== undefined)).size !== fields.filter(value => value !== undefined).length)
    throw new Error('横轴、纵轴、点大小和分组必须使用不同列。');
  const [x = -1, y = -1, size = -1, group = -1] = fields.map(name => {
    if (name === undefined) return -1;
    const index = headers.indexOf(name);
    if (index < 0 || index > 31 || index !== headers.lastIndexOf(name)) throw new Error(`找不到唯一表头「${name}」。`);
    return index;
  });
  if (rows.length < 2 || rows.length > 25) throw new Error('散点图支持 1–24 个数据行。');
  const points = rows.slice(1).map((row, index) => {
    const number = (column: number, positive = false) => {
      const value = row[column] ?? '';
      const numeric = Number(value);
      if (!/^[+-]?\d{1,10}(?:\.\d{1,6})?$/u.test(value) || Math.abs(numeric) > 1e9 || positive && numeric < 0)
        throw new Error(`第 ${index + 1} 行含无效的散点数值。`);
      return numeric;
    };
    const name = group < 0 ? undefined : (row[group] ?? '').normalize('NFC');
    if (name !== undefined && (name.length > 40 || !tableChartLabelPattern.test(name))) throw new Error(`第 ${index + 1} 行的分组须为 1–40 字的纯文本。`);
    return { x: number(x), y: number(y), ...(size < 0 ? {} : { size: number(size, true) }), ...(name === undefined ? {} : { group: name }) };
  });
  return { x: spec.x, y: spec.y, points };
}

export function scatterText(data: ScatterData) {
  return [`散点图：${data.x} / ${data.y}`, ...data.points.map(point =>
    [point.x, point.y, point.size === undefined ? '' : `大小 ${point.size}`, point.group ?? ''].filter(value => value !== '').join(' · '))].join('\n');
}
