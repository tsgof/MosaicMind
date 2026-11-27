import { describe, expect, it } from 'vitest';
import { planTableScatter } from './markdownTableScatter';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { materializeLinkedTableCharts } from '../domain/markdownLinkedTableChart';
import { htmlNode } from '../services/markdownHtml';

const table = '| X | Y | Size | Group |\r\n| --- | --- | --- | --- |\r\n| -1 | 42.5 | 9 | 甲 |\r\n| 3 | 7 | 0 | 乙 |';
const mapping = { version: 1 as const, x: 'X', y: 'Y', size: 'Size', group: 'Group' };
const source = `${table}  \r\n\r\n正文`;
const bind = (input = source) => {
  const plan = planTableScatter({ source: input, tableFrom: 0, mapping });
  const { from, insert } = plan.patch;
  return { ...plan, bound: input.slice(0, from) + insert + input.slice(from) };
};

describe('linked scatter charts', () => {
  it('inserts a versioned mapping without changing original text and derives export data', () => {
    const { data, patch, bound } = bind();
    expect(data.points).toEqual([{ x: -1, y: 42.5, size: 9, group: '甲' }, { x: 3, y: 7, size: 0, group: '乙' }]);
    expect(bound.replace(patch.insert, '')).toBe(source);
    expect(patch.insert).toMatch(/\r\n```table-scatter\r\n\{"version":1,/u);
    const updated = bound.replace('42.5', '51');
    const parsed = analyzeMarkdown(updated);
    expect(parsed.tree.children.map(node => htmlNode(node)).join('')).toContain('data-scatter-chart=');
    expect(materializeLinkedTableCharts(parsed.ast, updated)[1]).toMatchObject({ lang: 'text', value: expect.stringContaining('-1 · 51 · 大小 9 · 甲') });
  });
  it('binds by header after reorder, stops on ambiguity or invalid values', () => {
    const { bound, patch } = bind();
    const reorderedTable = table.replace('| X | Y |', '| Y | X |').replace('| -1 | 42.5 |', '| 42.5 | -1 |').replace('| 3 | 7 |', '| 7 | 3 |');
    const reordered = bound.replace(table, reorderedTable);
    expect(materializeLinkedTableCharts(analyzeMarkdown(reordered).ast, reordered)[1]).toMatchObject({ value: expect.stringContaining('-1 · 42.5') });
    for (const target of [bound.replace('| X | Y |', '| X | X |'), bound.replace('42.5', 'not a number'), bound.replace(patch.insert, '\r\n\r\n正文' + patch.insert)]) {
      expect(analyzeMarkdown(target).tree.children.map(node => htmlNode(node)).join('')).toContain('联动图表暂不可用');
    }
    expect(() => planTableScatter({ source: source.replace('| 9 |','| -9 |'), tableFrom: 0, mapping })).toThrow('无效');
    expect(() => planTableScatter({ source, tableFrom: 0, mapping: { ...mapping, y: 'X' } })).toThrow('不同列');
  });
});
