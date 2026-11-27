import { z } from 'zod';
import type { Nodes } from 'mdast';
import { deriveMapChart, mapChartLanguage, mapChartSpec } from '../domain/markdownTableMap';
import { matchManagedMapValues, type ManagedGeoJson } from '../domain/managedGeoJson';
import { resourceId } from '../domain/resourceIdentity';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { queryMarkdownTables } from '../editor/markdownTables';
import { planTableChartFence } from './markdownTableChart';

const mapPlanSchema = z.strictObject({ source: z.string().max(262144), tableFrom: z.number().int().nonnegative(), mapping: mapChartSpec });
export function planTableMap(input: z.input<typeof mapPlanSchema>, geometry: ManagedGeoJson) {
  const { source, tableFrom, mapping } = mapPlanSchema.parse(input);
  const table = queryMarkdownTables(source).find(table => table.from === tableFrom);
  if (!table) throw new Error('找不到该顶层 GFM 表格，请重新选择。');
  const data = deriveMapChart(table.rows, mapping);
  matchManagedMapValues(geometry, data.rows);
  return { data, patch: planTableChartFence(source, table, mapChartLanguage, JSON.stringify(mapping), true) };
}

export function tableMapSources(source: string) {
  const choices = new Map<string, string>();
  const ast = analyzeMarkdown(source, 'references').ast;
  const visit = (node: Nodes) => {
    if (node.type === 'link' && resourceId(node.url)) {
      const label = node.children.map(child => child.type === 'text' ? child.value : '').join('');
      if (/\.(?:geojson|json)$/iu.test(label)) choices.set(node.url, label);
    } else if (node.type === 'code' && node.lang === mapChartLanguage && !node.meta && node.value.length <= 2048) {
      try {
        const result = mapChartSpec.safeParse(JSON.parse(node.value));
        if (result.success && !choices.has(result.data.map)) choices.set(result.data.map, '已绑定的地图附件');
      } catch { /* Only valid bindings are candidates. */ }
    } else if ('children' in node) node.children.forEach(visit);
  };
  visit(ast);
  return [...choices].map(([uri, label]) => ({ uri, label }));
}
