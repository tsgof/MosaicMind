import { describe, expect, it } from 'vitest';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { planMarkdownTable, queryMarkdownTables, type TableAction } from './markdownTables';

const fixture = '| 项目 | 数量 |\n| :--- | ---: |\n| **原文** | 42 |';
function apply(source: string, actions: TableAction[], tableFrom = queryMarkdownTables(source)[0]!.from) {
  const patches = planMarkdownTable({ source, tableFrom, actions });
  for (const p of [...patches].reverse()) source = source.slice(0, p.from) + p.insert + source.slice(p.to);
  return source;
}
describe('snapshot-bound GFM table edits', () => {
  it.each(['\n', '\r\n'])('preserves BOM, unknown syntax, EOL and Unicode outside the target (%j)', eol => {
    const prefix = '\ufeff前言 🧩  ' + eol + eol, suffix = eol + eol + ':unknown[原文]  ' + eol;
    const source = prefix + fixture.replaceAll('\n', eol) + suffix;
    const output = apply(source, [{ kind: 'set_cell', row: 1, column: 0, value: '中文🧩 é | `a|b`' }]);
    expect(output.startsWith(prefix)).toBe(true); expect(output.endsWith(suffix)).toBe(true);
    expect(output.slice(prefix.length, -suffix.length)).toBe(['| 项目 | 数量 |', '| :--- | ---: |', '| 中文🧩 é \\| `a\\|b` | 42 |'].join(eol));
    expect(analyzeMarkdown(output).tree.children.some(node => node.type === 'element' && node.tagName === 'table')).toBe(true);
  });
  it('uses GFM ranges for escaped pipes, code spans, optional borders and indentation', () => {
    const source = '  A\\|B | `x\\|y`\n  :--- | ---:\n  left | z\\|\n';
    expect(queryMarkdownTables(source)[0]!.rows).toEqual([['A\\|B', '`x\\|y`'], ['left', 'z\\|']]);
    const output = apply(source, [{ kind: 'set_alignment', column: 1, align: 'center' }]);
    expect(output).toBe('  | A\\|B | `x\\|y` |\n  | :--- | :---: |\n  | left | z\\| |\n');
  });
  it('does not discover table-looking fenced code, frontmatter or nested blocks', () => {
    const source = '---\n' + fixture + '\n---\n\n```md\n' + fixture + '\n```\n\n' + fixture.replace(/^/gm, '> ');
    expect(queryMarkdownTables(source)).toEqual([]);
    expect(() => planMarkdownTable({ source, tableFrom: 0, actions: [{ kind: 'delete_table' }] })).toThrow();
  });
  it('applies sequential row/column actions, retaining Markdown and alignment', () => {
    const result = apply(fixture, [
      { kind: 'insert_column', column: 1 }, { kind: 'set_cell', row: 0, column: 1, value: '状态' },
      { kind: 'set_alignment', column: 1, align: 'center' }, { kind: 'insert_row', row: 1 },
      { kind: 'set_cell', row: 1, column: 1, value: '已完成' }, { kind: 'delete_column', column: 2 },
    ]);
    expect(result).toBe('| 项目 | 状态 |\n| :--- | :---: |\n|  | 已完成 |\n| **原文** |  |');
    expect(apply(result, [{ kind: 'delete_row', row: 1 }])).toBe('| 项目 | 状态 |\n| :--- | :---: |\n| **原文** |  |');
  });
  it('pads missing cells without discarding excess cell content', () => {
    const ragged = '| A | B |\n| --- | --- |\n| a |';
    expect(apply(ragged, [{ kind: 'set_cell', row: 1, column: 1, value: '补齐' }])).toContain('| a | 补齐 |');
    expect(() => apply(ragged.replace('| a |', '| a | b | EXTRA |'), [{ kind: 'delete_column', column: 1 }])).toThrow();
  });
  it('deletes only the selected table, with exact source offsets even when tables repeat', () => {
    const source = fixture + '\n\n间隔\n\n' + fixture;
    const tables = queryMarkdownTables(source);
    expect(apply(source, [{ kind: 'delete_table' }], tables[1]!.from)).toBe(fixture + '\n\n间隔\n\n');
  });
  it.each<TableAction>([
    { kind: 'insert_row', row: 0 }, { kind: 'delete_row', row: 0 }, { kind: 'delete_row', row: 2 },
    { kind: 'set_cell', row: 20, column: 0, value: 'x' }, { kind: 'insert_column', column: 3 },
    { kind: 'set_alignment', column: 2, align: 'left' }, { kind: 'set_cell', row: 1, column: 0, value: '换\n行' },
  ])('rejects invalid actions before producing a patch: %j', action => {
    expect(() => apply(fixture, [action])).toThrow();
  });
  it('rejects stale boundaries, final-column deletion, mixed EOL and capacity overflow', () => {
    expect(() => apply(fixture, [{ kind: 'delete_table' }], 2)).toThrow();
    expect(() => apply('| A |\n| --- |', [{ kind: 'delete_column', column: 0 }])).toThrow();
    expect(() => apply(fixture.replace('\n', '\r\n'), [{ kind: 'delete_table' }])).toThrow();
    expect(() => apply(fixture, Array.from({ length: 100 }, () => ({ kind: 'insert_row' as const, row: 1 })))).toThrow();
    expect(() => queryMarkdownTables('x'.repeat(262145))).toThrow();
    const nearLimit = '前'.repeat(262144 - fixture.length - 2) + '\n\n' + fixture;
    expect(() => apply(nearLimit, [{ kind: 'set_cell', row: 1, column: 1, value: '超出容量'.repeat(20) }])).toThrow('容量');
  });
});
