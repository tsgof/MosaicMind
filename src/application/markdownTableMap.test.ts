import { expect, it } from 'vitest';
import { planTableMap, tableMapSources } from './markdownTableMap';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { resolveLinkedTableCharts } from '../domain/markdownLinkedTableChart';
import { parseManagedGeoJson } from '../domain/managedGeoJson';
import { patchExportSource } from '../services/markdownExportSource';
import { tableMapUrl } from '../services/tableMapFiles';

const uri = 'mosaicmind-resource:11111111-1111-4111-a111-111111111111';
const newUri = 'mosaicmind-resource:22222222-2222-4222-a222-222222222222';
const header = '🧩 前文\r\n\r\n';
const table = '| 地区 | 数值 |\r\n| --- | --- |\r\n| 区甲 | 0 |';
const source = `${header}${table}\r\n\r\n[地图.geojson](${uri})`;
const input = { source, tableFrom: header.length, mapping: { version: 1 as const, category: '地区', value: '数值', map: uri } };
const geo = parseManagedGeoJson(new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature',
  properties: { name: '区甲' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
}] })));
const bind = () => {
  const { patch } = planTableMap(input, geo);
  return { patch, text: source.slice(0, patch.from) + patch.insert + source.slice(patch.to) };
};
it('binds a fixed source and discovers only the chart property and attachment as portable resources', () => {
  expect(tableMapSources(source)).toEqual([{ uri, label: '地图.geojson' }]);
  const { patch, text } = bind();
  expect(text.replace(patch.insert, '')).toEqual(source);
  const augmented = text + `\r\n\r\n\x60\x60\x60json\r\n{"map":"${uri}"}\r\n\x60\x60\x60`;
  const targets = analyzeMarkdown(augmented, 'references').exportTargets?.targets ?? [];
  expect(targets).toHaveLength(2);
  for (const { start, end, url } of targets) expect([augmented.slice(start, end), url]).toEqual([uri, uri]);
  const relocated = patchExportSource(augmented, targets.map(({ start, end }) => ({ start, end, value: newUri })));
  expect(relocated).toContain(`{"map":"${uri}"}`);
  const edited = relocated.replace('| 区甲 | 0 |', '| 区甲 | 12 |');
  expect([...resolveLinkedTableCharts(analyzeMarkdown(edited).ast, edited).values()]).toEqual([{ map: { map: newUri, rows: [{ name: '区甲', value: 12 }] } }]);
});
it('rejects remote references in a chart and nonmatching regions before creating the patch', () => {
  expect(() => planTableMap({ ...input, mapping: { ...input.mapping, map: 'https://example.com/map.geojson' } }, geo)).toThrow('本笔记已导入的附件');
  expect(() => planTableMap({ ...input, source: source.replace('区甲', '区乙') }, geo)).toThrow('不在选定地图中');
  const { text } = bind();
  const remote = text.replace(uri, 'https://example.com/never-fetched');
  expect([...resolveLinkedTableCharts(analyzeMarkdown(remote).ast, remote).values()]).toMatchObject([{ error: expect.stringContaining('受管') }]);
});
it('parses only explicit HTTPS download inputs without authority secrets', () => {
  expect(tableMapUrl('https://example.com/map.geojson#view').href).toBe('https://example.com/map.geojson');
  for (const url of ['http://example.com/map', 'file:///map', 'https://user:pass@example.com/map', 'https://127.0.0.1/map', 'https://example.com:444/map'])
    expect(() => tableMapUrl(url)).toThrow();
});
