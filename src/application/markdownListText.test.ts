import { describe, expect, it } from 'vitest';
import { planMarkdownListText } from './markdownListText';

function edit(source: string, itemFrom: number, expected: string, text: string) {
  const [patch] = planMarkdownListText({ source, itemFrom, expected, text });
  return patch ? source.slice(0, patch.from) + patch.insert + source.slice(patch.to) : source;
}

describe('fixed, local list text edits', () => {
  it('edits only the requested duplicate item and preserves CRLF, indentation and whitespace', () => {
    const source = '🧩 前文\r\n\r\n  - 重复\r\n  - 重复 \t\r\n  - 相邻\r\n\r\n结尾\r\n';
    expect(edit(source, source.lastIndexOf('- 重复'), '重复', '更新🧪')).toBe(
      '🧩 前文\r\n\r\n  - 重复\r\n  - 更新🧪 \t\r\n  - 相邻\r\n\r\n结尾\r\n',
    );
  });

  it.each([
    ['3) 编号\n4) 下一项', '编号', '3) 修改\n4) 下一项'],
    ['+ [X]  已完成\n+ [ ] 待办', '已完成', '+ [X]  修改\n+ [ ] 待办'],
    ['-\t[ ]\t待办\n- 第二项', '待办', '-\t[ ]\t修改\n- 第二项'],
    ['- 普通\n\n- 松散项\n', '普通', '- 修改\n\n- 松散项\n'],
  ])('preserves the marker and other items in %j', (source, expected, result) => {
    expect(edit(source, 0, expected, '修改')).toBe(result);
  });

  it.each([
    ['> - 内容', 2],
    ['- 父项\n  - 内容', 7],
    ['- 内容\n  - 子项', 0],
    ['- 内容\n\n  第二段', 0],
    ['- 内容\n  续行', 0],
    ['- **内容**', 0],
    ['- [内容](https://example.test)', 0],
    ['- 内&#23481;', 0],
    ['```markdown\n- 内容\n```', 12],
  ])('rejects targets outside a top-level plain, single-line item: %j', (source, itemFrom) => {
    expect(() => edit(source, itemFrom, '内容', '不能写')).toThrow('不是可编辑');
  });

  it.each([
    '',
    ' 内文',
    '内文 ',
    '多\r\n行',
    '多\n行',
    '\u2028',
    '[x] 任务',
    '## 标题',
    '> 引用',
    '1. 子项',
    '**粗体**',
    '[链接](#目标)',
    'https://example.test',
    '<img src=x>',
    '---',
    '\ud800',
  ])('rejects blank, malformed, multiline or structural replacement %j', (text) => {
    expect(() => edit('- 内容\n- 相邻', 0, '内容', text)).toThrow();
  });

  it('rejects stale intent without guessing a new location and emits no patch for unchanged text', () => {
    const source = '- 其他\n- 内容';
    expect(() => edit(source, 0, '内容', '修改')).toThrow('原文已变化');
    expect(planMarkdownListText({ source, itemFrom: 5, expected: '内容', text: '内容' })).toEqual([]);
  });
});
