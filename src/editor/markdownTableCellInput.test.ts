import { describe, expect, it } from 'vitest';
import { planMarkdownTableCellInput, queryMarkdownTables, readMarkdownTableCellInput, tableActionSchema } from './markdownTables';

const table = '| 项目 | 内容 |\r\n| --- | ---: |\r\n| 甲 | **上<br>下** `字面<br>` \\<br> &lt;br&gt; |';
const source = `# 前文  \r\n\r\n${table}\r\n\r\n${table}\r\n\r\n尾部  \r\n`;
const location = { source, tableFrom: source.lastIndexOf(table), row: 1, column: 1 };

describe('visual Markdown table cell line breaks', () => {
  it('opens real breaks as newlines without decoding escaped and literal tokens', () => {
    expect(readMarkdownTableCellInput(location)).toBe('**上\n下** `字面<br>` \\<br> &lt;br&gt;');
    expect(queryMarkdownTables(source)[1]?.rows[1]?.[1]).toBe('**上<br>下** `字面<br>` \\<br> &lt;br&gt;');
  });

  it('uses the same set_cell semantics without changing another table, physical lines, or surrounding bytes', () => {
    const [patch] = planMarkdownTableCellInput(location, '\n上 | `a|b`\n\n下\n');
    expect(patch).toEqual({ from: location.tableFrom, to: location.tableFrom + table.length, expected: table,
      insert: '| 项目 | 内容 |\r\n| --- | ---: |\r\n| 甲 | <br>上 \\| `a\\|b`<br><br>下<br> |' });
    const next = source.slice(0, patch!.from) + patch!.insert + source.slice(patch!.to);
    expect(next.split('\r\n')).toHaveLength(source.split('\r\n').length);
    expect(queryMarkdownTables(next)[0]?.expected).toBe(table);
    expect(readMarkdownTableCellInput({ ...location, source: next })).toBe('\n上 \\| `a\\|b`\n\n下\n');
    expect(tableActionSchema.safeParse({ kind: 'set_cell', row: 1, column: 1, value: '上\n下' }).success).toBe(false);
  });

  it('does not silently turn a staged line break into a literal token', () => {
    for (const input of ['`a\nb`', '反斜线\\\n后文', '[链接](https://example.com/a\nb)']) {
      expect(() => planMarkdownTableCellInput(location, input)).toThrow('不支持换行的 Markdown 语法');
    }
  });

  it('enforces the original set_cell bound on the encoded value', () => {
    const lastValid = '字'.repeat(8188) + '\n';
    expect(planMarkdownTableCellInput(location, lastValid)).toHaveLength(1);
    expect(() => planMarkdownTableCellInput(location, lastValid + '字')).toThrow('8192');
  });
});
