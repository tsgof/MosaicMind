import { expect, it } from 'vitest';
import { planMarkdownTableMove, queryMarkdownTables, tablePlanSchema } from './markdownTables';
import type { TableMoveAction } from './markdownTableMove';

function moved(source: string, action: TableMoveAction, tableFrom = queryMarkdownTables(source)[0]!.from) {
  const [patch] = planMarkdownTableMove({ source, tableFrom, action });
  if (!patch) return source;
  expect(source.slice(patch.from, patch.to)).toBe(patch.expected);
  return source.slice(0, patch.from) + patch.insert + source.slice(patch.to);
}

it('moves data rows by final index, preserves physical lines and only targets the given duplicate', () => {
  const eol = '\r\n';
  const header = '| 字 | 值 |\t\r\n| :--- | ---: |';
  const rows = ['  | **甲** | `a\\|b` |\t', '|  乙  | 2 |  ', '  丙 | 3   '];
  const original = [header, ...rows].join(eol);
  const prefix = '\uFEFF标题 🧩\r\n\r\n' + original + '\r\n\r\n';
  const tail = '\r\n\r\n:unknown[尾]  \r\n';
  const result = moved(prefix + original + tail, { kind: 'move_row', from: 1, to: 3 }, prefix.length);
  expect(result).toBe(prefix + [header, rows[1], rows[2], rows[0]].join(eol) + tail);
  expect(moved(result, { kind: 'move_row', from: 3, to: 1 }, prefix.length)).toBe(prefix + original + tail);
});

it('moves raw cells and delimiter alignment together in either direction, preserving quotes, escape and padding', () => {
  const source = '| A  |B| C | \r\n|  :----  |:---: |---:|\t\r\n  | `q\\|r`  |x\\|y| z |  \r\n|  n |**m** | k|\r\n\r\n留白  ';
  const expected = '|B| C | A  | \r\n|:---: |---:|  :----  |\t\r\n  |x\\|y| z | `q\\|r`  |  \r\n|**m** | k|  n |\r\n\r\n留白  ';
  const result = moved(source, { kind: 'move_column', from: 0, to: 2 });
  expect(result).toBe(expected);
  expect(queryMarkdownTables(result)[0]!.align).toEqual(['center', 'right', 'left']);
  expect(moved(result, { kind: 'move_column', from: 2, to: 0 })).toBe(source);
  expect(moved('a|b\n:---|---:\n1|2  ', { kind: 'move_column', from: 1, to: 0 })).toBe('b|a\n---:|:---\n2|1  ');
});

it('rejects ranges and potentially lossy columns, allows preserving a short raw data row, and reports a no-op', () => {
  const ragged = '| A | B |\n| --- | --- |\n| short |\n| n | v |';
  expect(moved(ragged, { kind: 'move_row', from: 1, to: 2 })).toBe('| A | B |\n| --- | --- |\n| n | v |\n| short |');
  expect(() => moved(ragged, { kind: 'move_column', from: 0, to: 1 })).toThrow('不规则行');
  expect(() => moved('A|B|C\n---|---|---\nx||z', { kind: 'move_column', from: 1, to: 0 })).toThrow('改变表格的 Markdown 解析结果');
  expect(() => moved(ragged.replace('short |', 'a | b | extra |'), { kind: 'move_column', from: 0, to: 1 })).toThrow('顶层 GFM');
  expect(() => moved(ragged, { kind: 'move_row', from: 0, to: 1 })).toThrow();
  expect(() => moved('| A |\n| --- |\n| 1 |', { kind: 'move_row', from: 1, to: 2 })).toThrow();
  expect(() => moved('| A |\n| --- |', { kind: 'move_column', from: 0, to: 1 })).toThrow();
  const move = { kind: 'move_column', from: 0, to: 0 } as const;
  expect(planMarkdownTableMove({ source: ragged, tableFrom: 0, action: move })).toEqual([]);
  expect(tablePlanSchema.safeParse({ source: ragged, tableFrom: 0, actions: [move] }).success).toBe(false);
});
