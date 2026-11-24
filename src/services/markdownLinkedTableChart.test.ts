// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { planTableChart } from '../application/markdownTableChart';
import { tableChartSnapshots } from '../application/markdownTableChartRefresh';
import { materializeLinkedTableCharts } from '../domain/markdownLinkedTableChart';
import { analyzeMarkdown } from './markdownPipeline';
import { convertMarkdownExport, renderMarkdownHtml } from './markdownFormatExport';

const table = '| Month | Sales |\n| --- | --- |\n| Jan | 4 |\n| Feb | 6 |';
const input = { source: table, tableFrom: 0, options: { kind: 'bar' as const, category: 0, value: 1 } };
const insert = (source: string, mode: 'snapshot' | 'linked' = 'linked') => {
  const { patch } = planTableChart({ ...input, source }, mode);
  return source.slice(0, patch.from) + patch.insert + source.slice(patch.to);
};
const html = (source: string) => new DOMParser().parseFromString(renderMarkdownHtml(analyzeMarkdown(source).tree), 'text/html');
const diagrams = (source: string) => [...html(source).querySelectorAll('pre[data-mermaid-source]')].map(node => node.textContent);

it('inserts an adjacent CRLF binding without copying values or changing existing bytes', () => {
  const source = '# Note\r\n\r\n' + table.replaceAll('\n', '\r\n') + '  \r\n\r\nTail';
  const { patch } = planTableChart({ ...input, source, tableFrom: source.indexOf('|') }, 'linked');
  expect(source.slice(patch.from)).toBe('\r\n\r\nTail');
  expect(patch.insert).toBe('\r\n\r\n```table-chart\r\n{"version":1,"kind":"bar","category":"Month","value":"Sales"}\r\n```\r\n');
  expect(diagrams(source.slice(0, patch.from) + patch.insert + source.slice(patch.to))[0]).toContain('bar [4, 6]');
});

it('recalculates only the linked chart from the current values and survives reordered columns', () => {
  const source = insert(insert(table, 'snapshot'));
  const edited = source.replace(table, '| Sales | Month |\n| --- | --- |\n| 11 | Jan |\n| 2 | Feb |');
  expect(diagrams(edited)).toEqual([
    'xychart\n    x-axis ["Jan", "Feb"]\n    bar [11, 2]',
    'xychart\n    x-axis ["Jan", "Feb"]\n    bar [4, 6]',
  ]);
  expect(tableChartSnapshots(edited, 0)).toHaveLength(1);
  const ast = analyzeMarkdown(edited).ast;
  expect(ast.children[1]).toMatchObject({ lang: 'table-chart', value: expect.stringContaining('"value":"Sales"') });
  expect(materializeLinkedTableCharts(ast, edited)[1]).toMatchObject({ lang: 'mermaid', value: expect.stringContaining('bar [11, 2]') });
});

it.each([
  ['deleted table', (source: string) => source.slice(table.length), '找不到上方'],
  ['intervening body', (source: string) => source.replace('```table-chart', 'Other body\n\n```table-chart'), '找不到上方'],
  ['renamed header', (source: string) => source.replace('| Sales |', '| Price |'), '找不到唯一表头'],
  ['invalid cell', (source: string) => source.replace('Jan | 4', 'Jan | pending'), '普通数字'],
  ['malformed config', (source: string) => source.replace('"version":1', '"version":2'), '联动配置无效'],
  ['nested chart', (source: string) => source.split('\n').map(line => `> ${line}`).join('\n'), '找不到上方'],
])('shows no stale chart for %s', (_name, edit, reason) => {
  const source = edit(insert(table));
  const document = html(source);
  expect(document.querySelector('pre[data-mermaid-source]')).toBeNull();
  expect(document.body.textContent).toContain(reason);
});

it('requires distinct, uniquely identifiable column headers for linked insertion only', () => {
  const source = table.replace('| Sales |', '| Month |');
  expect(() => insert(source)).toThrow(/唯一表头/);
  expect(diagrams(insert(source, 'snapshot'))[0]).toContain('bar [4, 6]');
});


it('exports the current chart source to reStructuredText and leaves the binding in Markdown', async () => {
  const source = insert(table).replace('Jan | 4', 'Jan | 13');
  const result = await convertMarkdownExport(source, 'Report', 'rst');
  const text = new TextDecoder().decode(result.data);
  expect(text).toContain('bar [13, 6]');
  expect(text).not.toContain('"version":1');
  expect(source).toContain('```table-chart');
});
