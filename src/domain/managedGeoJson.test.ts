import { expect, it } from 'vitest';
import { geoJsonLimits, matchManagedMapValues, parseManagedGeoJson } from './managedGeoJson';

const feature = (name: string, x: number) => ({ type: 'Feature', properties: { name, unused: 'removed' }, geometry: {
  type: 'Polygon', coordinates: [[[x, 0], [x, 2], [x + 2, 2], [x + 2, 0], [x, 0]]],
} });
const bytes = (...features: unknown[]) => new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features, ignored: 'removed' }));

it('keeps the validated named geometry and matches literal region names without conflating missing data with zero', () => {
  const map = parseManagedGeoJson(bytes(feature('区甲', 0), feature('区乙', 3)));
  expect(map.features[0]?.properties).toEqual({ name: '区甲' });
  expect(map).not.toHaveProperty('ignored');
  expect(matchManagedMapValues(map, [{ name: '区甲', value: 0 }])).toEqual([{ name: '区甲', value: 0 }, { name: '区乙', value: null }]);
  expect(() => matchManagedMapValues(map, [{ name: '区', value: 0 }])).toThrow('不在选定地图中');
  expect(() => matchManagedMapValues(map, [{ name: '区甲', value: 0 }, { name: '区甲', value: 1 }])).toThrow('重复');
});
it('rejects broken rings, out-of-range coordinates, duplicate names and invalid bytes', () => {
  const invalid = feature('区甲', 0);
  invalid.geometry.coordinates[0]?.pop();
  expect(() => parseManagedGeoJson(bytes(invalid))).toThrow('闭合经纬度环');
  expect(() => parseManagedGeoJson(bytes(feature('区甲', 179)))).toThrow('闭合经纬度环');
  expect(() => parseManagedGeoJson(bytes(feature('区甲', 0), feature('区甲', 3)))).toThrow('重名区域');
  expect(() => parseManagedGeoJson(new Uint8Array([255]))).toThrow('UTF-8');
  expect(() => parseManagedGeoJson(new Uint8Array(geoJsonLimits.bytes + 1))).toThrow('2 MiB');
});
it('bounds total coordinates across separate valid regions', () => {
  const positions = Array.from({ length: 25_000 }, (_, i) => [i / 250, i % 2]);
  const large = (name: string) => ({ type: 'Feature', properties: { name }, geometry: {
    type: 'Polygon', coordinates: [[...positions, positions[0]]],
  } });
  expect(() => parseManagedGeoJson(bytes(large('区甲'), large('区乙')))).toThrow('50,000');
});
