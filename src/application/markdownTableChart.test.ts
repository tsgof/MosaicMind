import { describe, expect, it } from 'vitest';
import { planTableChart, type TableChartOptions } from './markdownTableChart';

const start = '| 类别 | 计数 |\r\n| --- | ---: |\r\n';
const body = '| 一月 | +11.25 |\r\n| 二月 | -0.0025 |  ';
const options: TableChartOptions = { kind: 'line', category: 0, value: 1 };
const plan = (source: string, override: Partial<TableChartOptions> = {}) =>
  planTableChart({ source, tableFrom: source.indexOf('| 类别'), options: { ...options, ...override } });

describe('table chart snapshots', () => {
  it('produces the selected column data and inserts after the exact original table without touching other bytes', () => {
    const source = `前缀🧩\r\n\r\n${start}${body}\r\n\r\n下段\r\n`;
    const { preview, patch } = plan(source);
    expect(preview).toEqual({
      points: [{ label: '一月', value: 11.25 }, { label: '二月', value: -0.0025 }],
      mermaid: 'xychart\n    x-axis ["一月", "二月"]\n    line [11.25, -0.0025]',
      insertAt: source.indexOf('\r\n\r\n下段'),
    });
    expect(patch).toEqual({ from: preview.insertAt, to: preview.insertAt, expected: '',
      insert: '\r\n\r\n```mermaid\r\nxychart\r\n    x-axis ["一月", "二月"]\r\n    line [11.25, -0.0025]\r\n```\r\n' });
  });

  it('separates the fence even at EOF or right before another Markdown block', () => {
    for (const tail of ['', '\n# 后续', '\r\n```js\r\na\r\n```']) {
      const source = start + '| 一月 | 0.000001 |' + tail;
      const { preview, patch } = plan(source, { kind: 'pie' });
      expect(preview.mermaid).toBe('pie showData\n    "一月" : 0.000001');
      expect(source.slice(patch.from)).toBe(tail);
    }
  });

  it.each([
    ['| 一月 | 1e2 |', '普通数字'], ['| 一月 | 1,200 |', '普通数字'], ['| 一月 | |', '普通数字'],
    ['| **一月** | 1 |', '纯文本'], ['| 一月" : 5 | 1 |', '纯文本'], ['| 内容``` | 3 |', '纯文本'],
    ['| A&#34; | 1 |', '纯文本'], ['| A | 1 |\r\n| A | 2 |', '类别重复'],
    ['| A | 1 |\r\n'.repeat(25), '1–24'],
  ])('rejects ambiguous or invalid input: %s', (rows, message) => {
    expect(() => plan(start + rows)).toThrow(message);
  });
  it('rejects nested tables, duplicate columns, empty and negative pie totals', () => {
    expect(() => plan((start + body).split('\r\n').map(line => '> ' + line).join('\r\n'))).toThrow('顶层');
    expect(() => plan(start + body, { value: 0 })).toThrow('不同');
    expect(() => plan(start + body, { kind: 'pie' })).toThrow('负数');
    expect(() => plan(start + '| 一月 | 0 |', { kind: 'pie' })).toThrow('大于零');
  });
});
