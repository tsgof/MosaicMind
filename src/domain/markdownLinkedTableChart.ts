import { deriveMapChart, mapChartLanguage, mapChartText, type MapChartData } from './markdownTableMap';
import { deriveMatrixChart, matrixChartKind, matrixChartKinds, matrixChartLanguages, matrixChartText, type MatrixChartData } from './markdownMatrixChart';
import { scatterData, scatterLanguage, scatterText, type ScatterData } from './markdownTableScatter';
import type { Code, Root, Table } from 'mdast';
import { z } from 'zod';
import { tableSourceRows } from './markdownTableCells';
import { chartData, chartKindSchema, type TableChartOptions } from './markdownTableChartData';

export const linkedTableChartLanguage = 'table-chart';
const header = z.string().min(1).max(128);
const specSchema = z.strictObject({ version: z.literal(1), kind: chartKindSchema, category: header, value: header });
export const linkedChartSourceLimit = 262144;
export const linkedChartLimitMessage = '实时联动仅支持不超过 262144 个 UTF-16 单元的文档。';

function columnFor(headers: readonly string[], name: string) {
  const index = headers.indexOf(name);
  if (index < 0 || index !== headers.lastIndexOf(name)) throw new Error(`找不到唯一表头「${name}」；请恢复列名，或重新插入联动图表。`);
  return index;
}

export function linkedChartSpec(headers: readonly string[], { kind, category, value }: TableChartOptions) {
  const spec = specSchema.safeParse({ version: 1, kind, category: headers[category], value: headers[value] });
  if (!spec.success) throw new Error('联动图表需要非空且不超过 128 字的类别和数值表头。');
  columnFor(headers, spec.data.category);
  columnFor(headers, spec.data.value);
  return spec.data;
}

export const linkedChartMissingTable = '找不到上方的顶层 GFM 表格；请把联动图表放回表格下方。';
export function isLinkedTableChartLanguage(language: string | null | undefined) {
  return language === linkedTableChartLanguage || language === scatterLanguage || language === mapChartLanguage || matrixChartKind(language) !== undefined;
}
type LinkedChart = { map: MapChartData } | { matrix: MatrixChartData } | { mermaid: string } | { scatter: ScatterData } | { error: string };

function resolveChart(source: string, node: Code, table?: Table, rows?: string[][]): LinkedChart {
  try {
    if (source.length > linkedChartSourceLimit) throw new Error(linkedChartLimitMessage);
    if (!table || !rows) throw new Error(linkedChartMissingTable);
    let config: unknown;
    if (!node.meta && node.value.length <= 2048) {
      try { config = JSON.parse(node.value); } catch { /* Report a single configuration error below. */ }
    }
    if (node.lang === scatterLanguage) return { scatter: scatterData(rows, config) };
    if (node.lang === mapChartLanguage) return { map: deriveMapChart(rows, config) };
    const matrix = matrixChartKind(node.lang);
    if (matrix) return { matrix: deriveMatrixChart(matrix, rows, config) };
    const spec = specSchema.safeParse(config);
    if (!spec.success) throw new Error('联动配置无效；请重新插入联动图表。');
    const { kind, category, value } = spec.data;
    const headers = rows[0] ?? [];
    return chartData(rows, table.align?.length ?? headers.length, { kind,
      category: columnFor(headers, category), value: columnFor(headers, value) });
  } catch (error) {
    return { error: error instanceof Error ? error.message : '无法生成联动图表。' };
  }
}

/** A chart binds to the preceding table in a contiguous top-level group of charts.
 * Resolve against the exact AST/source snapshot; never rewrite the Markdown. */
export function resolveLinkedTableCharts(ast: Root, source: string) {
  const charts = new Map<Code, LinkedChart>();
  if (!source.includes(linkedTableChartLanguage) && !source.includes(scatterLanguage) && !source.includes(mapChartLanguage) && !matrixChartKinds.some(kind => source.includes(matrixChartLanguages[kind]))) return charts;
  let table: Table | undefined;
  let rows: string[][] | undefined;
  for (const node of ast.children) {
    if (node.type === 'code' && isLinkedTableChartLanguage(node.lang)) {
      if (table && !rows && source.length <= linkedChartSourceLimit) rows = tableSourceRows(source, table);
      charts.set(node, resolveChart(source, node, table, rows));
    } else if (node.type === 'html' && node.value.startsWith('<!-- mosaicmind:table-layout ') &&
        table?.position && node.position?.start.line === table.position.end.line + 1) {
      // The layout comment changes only presentation, not chart data or adjacency.
      continue;
    } else if (node.type !== 'code' || node.lang?.toLowerCase() !== 'mermaid') {
      table = node.type === 'table' ? node : undefined;
      rows = undefined;
    }
  }
  return charts;
}

/** Text-based export formats get current chart source, not the binding configuration. */
export function materializeLinkedTableCharts(ast: Root, source: string): Root['children'] {
  const charts = resolveLinkedTableCharts(ast, source);
  return ast.children.map(node => {
    if (node.type !== 'code' || !isLinkedTableChartLanguage(node.lang)) return node;
    const chart = charts.get(node);
    if (chart && 'map' in chart) return { ...node, lang: 'text', value: mapChartText(chart.map) };
    if (chart && 'matrix' in chart) return { ...node, lang: 'text', value: matrixChartText(chart.matrix) };
    if (chart && 'scatter' in chart) return { ...node, lang: 'text', value: scatterText(chart.scatter) };
    return chart && 'mermaid' in chart ? { ...node, lang: 'mermaid', value: chart.mermaid }
      : { ...node, lang: 'text', value: `联动图表暂不可用：${(chart && 'error' in chart ? chart.error : undefined) ?? linkedChartMissingTable}` };
  });
}
