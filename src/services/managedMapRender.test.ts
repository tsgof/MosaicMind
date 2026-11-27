import { expect, it } from 'vitest';
import { parseManagedGeoJson } from '../domain/managedGeoJson';
import { managedMapSvg } from './managedMapRender';

const fixture = (names: string[]) => parseManagedGeoJson(new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection',
  features: names.map((name, x) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Polygon',
    coordinates: [[[x * 3, 0], [x * 3, 2], [x * 3 + 2, 2], [x * 3 + 2, 0], [x * 3, 0]]],
  } })),
})));

it('renders validated regions to an offline SVG without leaking the previous regions into another map', () => {
  const first = managedMapSvg(fixture(['甲区', '乙区']), [{ name: '甲区', value: 0 }]);
  expect(first).toMatch(/<svg[\s>]/u);
  expect(first).toContain('甲区');
  expect(first).toContain('乙区');
  expect(first).toMatch(/fill="#aeb7be"/u);
  const next = managedMapSvg(fixture(['丙区']), [{ name: '丙区', value: 25 }]);
  expect(next).toContain('丙区');
  expect(next).not.toContain('乙区');
  expect(() => managedMapSvg(fixture(['丙区']), [{ name: '甲区', value: 25 }])).toThrow('不在选定地图中');
});
