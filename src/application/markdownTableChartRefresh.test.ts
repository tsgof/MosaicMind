import { describe, expect, it } from 'vitest';
import { planTableChartRefresh, tableChartSnapshots } from './markdownTableChartRefresh';
import { planTableChart } from './markdownTableChart';

const table = '| 类别 | 数值 |\r\n| --- | --- |\r\n| 一月 | 4 |\r\n| 二月 | 6 |';
const prefix = '# 前缀🧩\r\n\r\n';
const bar = 'xychart\r\n    x-axis ["一月", "二月"]\r\n    bar [1, 2]';
const pie = 'pie showData\r\n    "一月" : 4\r\n    "二月" : 6';
const fence = (body: string, header = '```mermaid') => `${header}\r\n${body}\r\n\`\`\``;
const before = prefix + table + '\r\n\r\n';
const options = { kind: 'bar', category: 0, value: 1 } as const;
const plan = (source: string, chartFrom = before.length) => planTableChartRefresh({ source, tableFrom: prefix.length, chartFrom, options });

describe('explicit table chart refresh', () => {
  it('replaces only the chosen body and preserves CRLF and all other bytes', () => {
    const source = before + fence(bar) + '\r\n\r\n' + fence(pie) + '\r\n\r\n后文\r\n';
    const [first, second] = tableChartSnapshots(source, prefix.length);
    expect(first).toMatchObject({ from: before.length, line: 8, kind: 'bar' });
    expect(second).toMatchObject({ kind: 'pie' });
    const { patch, preview } = plan(source, first!.from);
    expect(preview.points).toEqual([{ label: '一月', value: 4 }, { label: '二月', value: 6 }]);
    expect(patch.expected).toBe(bar);
    expect(source.slice(0, patch.from) + patch.insert + source.slice(patch.to)).toEqual(source.replace('bar [1, 2]', 'bar [4, 6]'));
    expect(plan(source, second!.from).patch.expected).toBe(pie);
  });
  it('rediscovers the existing insertion output without new metadata and reports no change', () => {
    const source = prefix + table;
    const { patch } = planTableChart({ source, tableFrom: prefix.length, options });
    const inserted = source.slice(0, patch.from) + patch.insert + source.slice(patch.to);
    expect(tableChartSnapshots(inserted, prefix.length)).toHaveLength(1);
    expect(() => plan(inserted)).toThrow('无需替换');
  });
  it.each([
    fence(bar, '```mermaid {width=400}'), fence(bar, '~~~mermaid'), fence(bar, ' ```mermaid'), fence(bar.replace('xychart', 'xychart\r\n    title "Keep me"')),
    fence('graph TD\r\nA --> B'), fence(bar).replaceAll('\r\n', '\n').replace('xychart\n', 'xychart\r\n'),
    fence(bar).replace(/```$/u, ''),
    `非相邻正文\r\n\r\n${fence(bar)}`, '| X | Y |\r\n| --- | --- |\r\n\r\n' + fence(bar),
    fence('pie showData\r\n    "A" : 0'), fence(bar.replace('[1, 2]', '[2]')),
  ])('never includes unrelated, custom or malformed target %j', tail => {
    const source = before + tail;
    expect(tableChartSnapshots(source, prefix.length)).toEqual([]);
    expect(() => plan(source)).toThrow('找不到可替换');
  });
  it('stops at a customized intervening chart and still rejects invalid source data', () => {
    const source = before + fence(bar) + '\r\n\r\n' + fence('graph TD\r\nA --> B') + '\r\n\r\n' + fence(pie);
    expect(tableChartSnapshots(source, prefix.length)).toHaveLength(1);
    expect(() => plan(source, source.lastIndexOf('```mermaid'))).toThrow('找不到可替换');
    const invalid = before.replace('| 4 |', '| ? |') + fence(bar);
    expect(() => plan(invalid)).toThrow('普通数字');
  });
});
