import { findTableLayout } from '../editor/refreshMarkdownTableLayout';
import { isLinkedTableChartLanguage } from '../domain/markdownLinkedTableChart';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { tableChartData, tableChartLabelPattern, type TableChartOptions } from './markdownTableChart';
import { validateSourcePatches } from './markdownPatch';

interface ChartSnapshot {
  from: number;
  line: number;
  kind: TableChartOptions['kind'];
  body: { from: number; to: number; text: string; eol: string };
  mermaid: string;
}
const decimal = /^-?(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/u;
const validNumber = (text: string) => decimal.test(text) && Math.abs(Number(text)) <= 1e9;
const validLabels = (labels: string[]) => labels.length >= 1 && labels.length <= 24 && new Set(labels).size === labels.length &&
  labels.every(label => label.startsWith('"') && label.endsWith('"') && label.length <= 42 && tableChartLabelPattern.test(label.slice(1, -1)));

/** Only the plain chart forms emitted by the existing table-chart generator. */
function snapshotKind(code: string): ChartSnapshot['kind'] | null {
  const [head, ...rows] = code.split('\n');
  if (head === 'pie showData') {
    const pairs = rows.map(row => /^ {4}("[^"]+") : ([\d.]+)$/u.exec(row));
    return pairs.every(pair => pair && validNumber(pair[2]!)) && pairs.some(pair => Number(pair?.[2]) > 0) &&
      validLabels(pairs.map(pair => pair![1]!)) ? 'pie' : null;
  }
  const [axis = '', series = ''] = rows;
  const labels = /^ {4}x-axis \[(.+)\]$/u.exec(axis)?.[1]?.split(', ');
  const data = /^ {4}(bar|line) \[(.+)\]$/u.exec(series);
  const numbers = data?.[2]?.split(', ');
  return head === 'xychart' && rows.length === 2 && labels && validLabels(labels) && numbers?.length === labels.length && numbers.every(validNumber)
    ? (data![1] === 'bar' ? 'bar' : 'line') : null;
}

/** An adjacent group is a discovery boundary, not a persistent table/chart ID. */
export function tableChartSnapshots(source: string, tableFrom: number): ChartSnapshot[] {
  if (source.length > 262144) return [];
  const { children } = analyzeMarkdown(source, 'references').ast;
  const index = children.findIndex(node => node.type === 'table' && node.position?.start.offset === tableFrom);
  if (index < 0) return [];
  const result: ChartSnapshot[] = [];
  const marker = findTableLayout(source, tableFrom)?.marker;
  for (let i = index + (marker ? 2 : 1); i < children.length; i++) {
    const node = children[i];
    if (node?.type === 'code' && isLinkedTableChartLanguage(node.lang)) continue;
    if (node?.type !== 'code' || node.lang !== 'mermaid' || node.meta || node.value.length > 4096) break;
    const position = node.position;
    const from = position?.start.offset, to = position?.end.offset;
    if (!position || position.start.column !== 1 || from === undefined || to === undefined) break;
    const mermaid = node.value.replaceAll('\r\n', '\n');
    const kind = snapshotKind(mermaid);
    if (!kind) break;
    const raw = source.slice(from, to);
    const eol = raw.startsWith('```mermaid\r\n') ? '\r\n' : '\n';
    const body = mermaid.replaceAll('\n', eol);
    // Exact source validation protects indented, unclosed, mixed-EOL, hand-edited
    // or extended fences from earlier parsers' normalizations.
    if (raw !== '```mermaid' + eol + body + eol + '```') break;
    const bodyFrom = from + '```mermaid'.length + eol.length;
    result.push({ from, line: position.start.line, kind, mermaid,
      body: { from: bodyFrom, to: bodyFrom + body.length, text: body, eol } });
  }
  return result;
}

export function planTableChartRefresh(input: { source: string; tableFrom: number; chartFrom: number; options: TableChartOptions }) {
  const { source, tableFrom, chartFrom, options } = input;
  const chart = tableChartSnapshots(source, tableFrom).find(item => item.from === chartFrom);
  if (!chart) throw new Error('找不到可替换的相邻图表，请重新选择。');
  const { mermaid, points } = tableChartData({ source, tableFrom, options });
  if (mermaid === chart.mermaid) throw new Error('图表已与当前数据一致，无需替换。');
  const { from, to, text: expected, eol } = chart.body;
  const patch = { from, to, expected, insert: mermaid.replaceAll('\n', eol) };
  validateSourcePatches(source, [patch]);
  return { preview: { mermaid, points }, patch };
}
