import { describe, expect, it } from 'vitest';
import { planMarkdownTableCellInput, queryMarkdownTables, readMarkdownTableCellInput } from './markdownTables';

const lines = [
  'Note[^f]', '', '| A | B |', '| --- | --- |', '| Same | Target |', '',
  '> | A | B |', '> | --- | --- |', '> | Same | Target |', '',
  '[^f]: Note', '', '    | A | B |', '    | --- | --- |', '    | Same | Target |', '', 'After.', '',
];

describe('nested visual table input', () => {
  for (const eol of ['\n', '\r\n']) {
    it(`patches only the selected quoted or footnote cell (${JSON.stringify(eol)})`, () => {
      const source = lines.join(eol);
      expect(queryMarkdownTables(source)).toHaveLength(1);
      for (const prefix of ['> ', '    ']) {
        const tableFrom = source.indexOf(`${prefix}| A | B |`) + prefix.length;
        const location = { source, tableFrom, row: 1, column: 1, nested: true };
        expect(readMarkdownTableCellInput(location)).toBe('Target');
        const patches = planMarkdownTableCellInput(location, '**new** | value\nnext');
        expect(patches).toHaveLength(1);
        const { from, to, insert } = patches[0]!;
        const next = source.slice(0, from) + insert + source.slice(to);
        expect(next).toBe(source.replace(`${prefix}| Same | Target |`, `${prefix}| Same | **new** \\| value<br>next |`));
        expect(readMarkdownTableCellInput({ ...location, source: next })).toBe('**new** \\| value\nnext');
      }
    });
  }
  it('does not treat a top-level or list table as a nested edit target', () => {
    const source = lines.join('\n');
    const location = { source, tableFrom: source.indexOf('| A | B |'), row: 1, column: 1, nested: true };
    expect(() => planMarkdownTableCellInput(location, 'wrong')).toThrow();
    const list = '- | A | B |\n  | --- | --- |\n  | Same | Target |';
    expect(() => planMarkdownTableCellInput({ ...location, source: list, tableFrom: 2 }, 'wrong')).toThrow();
  });
});
