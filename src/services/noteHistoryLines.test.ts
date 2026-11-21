import { describe, expect, it } from 'vitest';
import { compareHistoryLines, historyLineLimits, type HistoryLine } from './noteHistoryLines';

function exactComparison(before: string, after: string) {
  const result = compareHistoryLines(before, after);
  if (result.kind !== 'lines') throw Error(`Expected exact rows, got ${result.kind}`);
  const rows = result.rows.filter((row): row is HistoryLine => row.kind !== 'omitted');
  return { ...result, rows };
}

describe('R06 exact history line comparison', () => {
  it('orders two distant edits in the historical → selected-target direction, without marking shared rows', () => {
    const context = 'one\ntwo\nthree\n';
    const { added, removed, rows } = exactComparison(`left 1\n${context}left 2`, `right 1\n${context}right 2`);
    expect([added, removed]).toEqual([2, 2]);
    expect(rows).toEqual([
      { kind: 'remove', raw: 'left 1\n' }, { kind: 'add', raw: 'right 1\n' },
      ...['one\n', 'two\n', 'three\n'].map(raw => ({ kind: 'equal', raw })),
      { kind: 'remove', raw: 'left 2' }, { kind: 'add', raw: 'right 2' },
    ]);
  });

  it.each([
    ['a\nb', ''], ['', 'a\nb'], ['abc', 'abc\n'], ['a\r\nb\r末尾', 'a\nb\r\n末尾\r'],
    ['\ufeff🧩  \r\n', '🧩 \n'], ['a\nr\nr\nb\nc', 'r\na\nr\nb\nd'],
  ])('preserves both originals %j → %j', (before, after) => {
    const { rows, added, removed } = exactComparison(before, after);
    expect(rows.filter(row => row.kind !== 'add').map(row => row.raw).join('')).toBe(before);
    expect(rows.filter(row => row.kind !== 'remove').map(row => row.raw).join('')).toBe(after);
    expect(added).toBe(rows.filter(row => row.kind === 'add').length);
    expect(removed).toBe(rows.filter(row => row.kind === 'remove').length);
  });

  it('distinguishes equal empty source from removal of the only physical blank line', () => {
    expect(compareHistoryLines('', '')).toEqual({ kind: 'equal' });
    expect(compareHistoryLines('\n', '')).toEqual({ kind: 'lines', added: 0, removed: 1, rows: [{ kind: 'remove', raw: '\n' }] });
  });

  it('never hides edits even at the tail or between many runs of unchanged lines', () => {
    const before = Array.from({ length: 5_002 }, (_, i) => `行 ${i}`);
    const after = before.map((text, i) => i % 60 === 0 || i === before.length - 1 ? `新 ${i}` : text);
    const result = compareHistoryLines(before.join('\n'), after.join('\n'));
    if (result.kind !== 'lines') throw Error(`Expected a bounded view; got ${result.kind}`);
    const edited = after.filter((text, i) => text !== before[i]);
    expect(result.rows.length).toBeLessThanOrEqual(historyLineLimits.rows);
    expect(result.rows.flatMap(row => row.kind === 'add' ? [row.raw.trimEnd()] : [])).toEqual(edited);
    const retained = result.rows.reduce((count, row) => count + (row.kind === 'omitted' ? row.count : Number(row.kind === 'equal')), 0);
    expect(retained).toBe(before.length - edited.length);
    expect(result.added).toBe(edited.length);
    expect(result.removed).toBe(edited.length);
  });

  it('returns a reason, never fabricated counts or a partial diff, when over a budget', () => {
    expect(compareHistoryLines('a'.repeat(historyLineLimits.characters), 'b')).toEqual({ kind: 'fallback', reason: 'size' });
    expect(compareHistoryLines('\n'.repeat(historyLineLimits.linesPerSide + 1), '')).toEqual({ kind: 'fallback', reason: 'lines' });
    expect(compareHistoryLines('a\n'.repeat(1_000), 'b\n'.repeat(1_000))).toEqual({ kind: 'fallback', reason: 'edits' });
  });
});
