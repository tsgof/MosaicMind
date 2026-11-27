import { z } from 'zod';

export const geoJsonLimits = { bytes: 2 * 1024 * 1024, regions: 500, points: 50_000 } as const;
const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(position).min(4).max(geoJsonLimits.points).refine(points => {
  const [first, last] = [points[0], points.at(-1)];
  return first?.[0] === last?.[0] && first?.[1] === last?.[1] && new Set(points.slice(0, -1).map(p => p.join(','))).size >= 3;
}, '区域环须闭合，并且至少有三个不同顶点。');
const polygon = z.array(ring).min(1).max(geoJsonLimits.points / 4);
const regionName = z.string().min(1).max(128).refine(value => value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value));
const geometry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: polygon }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygon).min(1).max(geoJsonLimits.points / 4) }),
]);
const collection = z.object({ type: z.literal('FeatureCollection'), features: z.array(z.object({ type: z.literal('Feature'),
  properties: z.object({ name: regionName }), geometry,
})).min(1).max(geoJsonLimits.regions) });
export type ManagedGeoJson = z.infer<typeof collection>;

/** Pure parsing, no renderer state or network. Strip all fields we do not render. */
export function parseManagedGeoJson(bytes: Uint8Array): ManagedGeoJson {
  if (!bytes.length || bytes.length > geoJsonLimits.bytes) throw new Error('GeoJSON 文件为空或超过 2 MiB。');
  let decoded: unknown;
  try { decoded = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error('地图文件不是有效的 UTF-8 GeoJSON。'); }
  const result = collection.safeParse(decoded);
  if (!result.success) throw new Error('地图须为合法的 Polygon / MultiPolygon FeatureCollection，每个区域须有名称及闭合经纬度环。');
  const seen = new Set<string>();
  let points = 0;
  for (const feature of result.data.features) {
    const name = feature.properties.name;
    if (seen.has(name)) throw new Error(`GeoJSON 中有重名区域「${name}」。`);
    seen.add(name);
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const part of polygons) for (const ring of part) {
      points += ring.length;
      if (points > geoJsonLimits.points) throw new Error('地图坐标点总数超过 50,000。');
    }
  }
  return result.data;
}

export function matchManagedMapValues(map: ManagedGeoJson, rows: readonly { name: string; value: number }[]) {
  const names = new Set(map.features.map(feature => feature.properties.name));
  const values = new Map<string, number>();
  for (const [index, { name, value }] of rows.entries()) {
    if (!names.has(name)) throw new Error(`第 ${index + 1} 行的区域「${name}」不在选定地图中。`);
    if (values.has(name)) throw new Error(`第 ${index + 1} 行的区域「${name}」重复。`);
    if (!Number.isFinite(value) || Math.abs(value) > 1e9) throw new Error(`第 ${index + 1} 行的区域数值超出范围。`);
    values.set(name, value);
  }
  return map.features.map(feature => ({ name: feature.properties.name, value: values.get(feature.properties.name) ?? null }));
}
