import { describe, expect, it } from 'vitest';
import { planMarkdownCodeLanguage } from './markdownCodeLanguage';

function edit(source: string, blockFrom: number, expected: string, language: string) {
  const [patch] = planMarkdownCodeLanguage({ source, blockFrom, expected, language });
  return patch ? source.slice(0, patch.from) + patch.insert + source.slice(patch.to) : source;
}

describe('exact fenced-code language labels', () => {
  it('replaces only the selected duplicate and preserves CRLF, body, Unicode, padding and info-string metadata', () => {
    const block = '```` \tjs  title=测试 🧩\r\n```other\r\n代码  \r\n`````  \r\n';
    const source = '开头 🧩\r\n\r\n' + block + '\r\n' + block + '\r\n结尾\r\n';
    const second = source.lastIndexOf('```` \tjs');
    expect(edit(source, second, 'js', 'typescript')).toBe(
      '开头 🧩\r\n\r\n' + block + '\r\n' + block.replace('\tjs', '\ttypescript') + '\r\n结尾\r\n',
    );
  });

  it.each([
    ['```\n第一行\n```\n', 0, '', '```python\n第一行\n```\n'],
    ['~~~ \t\n保留\n~~~', 0, '', '~~~ \tpython\n保留\n~~~'],
    ['  ~~~ruby\n  保留\n  ~~~', 2, 'ruby', '  ~~~python\n  保留\n  ~~~'],
    ['```unregistered\n保留\n```', 0, 'unregistered', '```python\n保留\n```'],
    ['```go\n```', 0, 'go', '```python\n```'],
  ])('changes the label in %j without consuming code or fence text', (source, offset, old, result) => {
    expect(edit(source, offset, old, 'python')).toBe(result);
  });

  it.each([
    ['```js\nbody', 0, 'js'],
    ['```js\nbody\n~~~,', 0, 'js'],
    ['````js\nbody\n```', 0, 'js'],
    ['```js\nbody\n    ```', 0, 'js'],
    ['    indented  code', 4, ''],
    ['> ```js\n> body\n> ```', 2, 'js'],
    ['- ```js\n  body\n  ```', 2, 'js'],
    ['```&lt;\nbody\n```', 0, '<'],
    ['```Mermaid\nflowchart LR\n```', 0, 'Mermaid'],
  ])('rejects a target without a precise ordinary top-level fence: %j', (source, offset, expected) => {
    expect(() => edit(source, offset, expected, 'python')).toThrow('代码块未闭合');
  });

  it.each(['', 'two words', 'js\nnew', 'js`', 'js~', 'js\tmeta', 'MERMAID', 'x'.repeat(65)])(
    'rejects invalid or reserved language %j',
    (language) => {
      expect(() => edit('```js\nbody\n```', 0, 'js', language)).toThrow('请选择普通代码语言');
    },
  );

  it('does not relocate a stale block or create an undo for the existing label', () => {
    const source = '```js\nbody\n```\n\n```py\nbody\n```';
    expect(() => edit(source, 0, 'py', 'rust')).toThrow('语言原文已变化');
    expect(planMarkdownCodeLanguage({ source, blockFrom: 0, expected: 'js', language: 'js' })).toEqual([]);
  });
});
