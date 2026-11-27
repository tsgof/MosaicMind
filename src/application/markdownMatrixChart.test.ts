import { expect, it } from 'vitest';
import { planMatrixChart } from './markdownMatrixChart';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { resolveLinkedTableCharts, materializeLinkedTableCharts } from '../domain/markdownLinkedTableChart';
import { htmlNode } from '../services/markdownHtml';

const table = '| 对象 | 速度 | 稳定 | 精度 |\r\n| --- | --- | --- | --- |\r\n| A | 10 | 20 | 30 |\r\n| B | 20 | 15 | 18 |';
const source = `${table}  \r\n\r\n保留段落`;
const mapping = { version: 1 as const, category: '对象', dimensions: ['速度', '稳定', '精度'] };
const bind = (kind: 'radar' | 'heatmap', input = source) => {
  const { patch } = planMatrixChart({ source: input, tableFrom: 0, kind, mapping });
  return { patch, bound: input.slice(0, patch.from) + patch.insert + input.slice(patch.to) };
};
const linked = (input: string) => [...resolveLinkedTableCharts(analyzeMarkdown(input).ast, input).values()];

it.each(['radar', 'heatmap'] as const)('derives %s from a non-destructive, reorder-safe binding and exposes export data', kind => {
  const { bound, patch } = bind(kind);
  expect(bound.replace(patch.insert, '')).toBe(source);
  expect(patch.insert).toContain(`\r\n\x60\x60\x60table-${kind}\r\n`);
  const reorder = bound.replace('| 速度 | 稳定 |', '| 稳定 | 速度 |').replace('| 10 | 20 | 30 |', '| 20 | 11 | 30 |').replace('| 20 | 15 | 18 |', '| 15 | 20 | 18 |');
  expect(linked(reorder)).toMatchObject([{ matrix: { kind, rows: [{ name: 'A', values: [11, 20, 30] }, { name: 'B', values: [20, 15, 18] }] } }]);
  const parsed = analyzeMarkdown(reorder);
  expect(parsed.tree.children.map(node => htmlNode(node)).join('')).toContain('data-matrix-chart=');
  expect(materializeLinkedTableCharts(parsed.ast, reorder)[1]).toMatchObject({ lang: 'text', value: expect.stringContaining('A：11 · 20 · 30') });
  expect(linked(reorder.replace('| 稳定 | 速度 |', '| 速度 | 速度 |'))).toMatchObject([{ error: expect.stringContaining('唯一表头') }]);
  expect(linked(reorder.replace('| 20 | 11 | 30 |', '| 20 | 无效 | 30 |'))).toMatchObject([{ error: expect.stringContaining('第 1 行「速度」') }]);
  expect(linked(bound.replace(patch.insert, '\r\n\r\n分隔段落' + patch.insert))).toMatchObject([{ error: expect.stringContaining('顶层 GFM 表格') }]);
});

it('allows signed heat values but rejects negative radar values and duplicate rows', () => {
  const negative = source.replace('| 10 |', '| -10 |');
  expect(linked(bind('heatmap', negative).bound)).toMatchObject([{ matrix: { rows: [{ values: [-10, 20, 30] }, { values: [20, 15, 18] }] } }]);
  expect(() => bind('radar', negative)).toThrow('非负');
  expect(() => bind('heatmap', source.replace('| B |', '| A |'))).toThrow('非空且唯一');
});
