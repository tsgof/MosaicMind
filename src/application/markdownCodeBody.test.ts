import { describe, expect, it } from 'vitest';
import { codeBodyInput, planMarkdownCodeBody, queryMarkdownCodeBodies } from './markdownCodeBody';
import { validateSourcePatches } from './markdownPatch';

function apply(source: string, input: string, index = 0) {
  const target = queryMarkdownCodeBodies(source)[index]!;
  const result = planMarkdownCodeBody(target, input, source.length)!;
  const { from, to, insert } = result.patch;
  validateSourcePatches(source, [result.patch]);
  return source.slice(0, from) + insert + source.slice(to);
}

describe('replacing only the editable code body', () => {
  it('keeps both delimiters, metadata, untouched duplicate, CRLF and bytes outside the body', () => {
    const block = '  ````js title="fixture"\r\n  const x = 1;  \r\n  ````';
    const source = `\uFEFF前文  \r\n\r\n${block}\r\n\r\n${block}\r\n\r\n末尾  \r\n`;
    expect(codeBodyInput(queryMarkdownCodeBodies(source)[1]!)).toBe('  const x = 1;  ');
    expect(apply(source, '甲😀\n  \n乙', 1)).toBe(source.slice(0, source.lastIndexOf(block)) +
      '  ````js title="fixture"\r\n甲😀\r\n  \r\n乙\r\n  ````\r\n\r\n末尾  \r\n');
  });

  it('can empty and refill a block without merging the closer into the code line', () => {
    expect(apply('```js\nabc\n```\n\n后文', '')).toBe('```js\n```\n\n后文');
    expect(apply('~~~js\n~~~\n\n后文', 'z')).toBe('~~~js\nz\n~~~\n\n后文');
    expect(apply('```\n```', '\n')).toBe('```\n\n\n```');
  });

  it('does not change the end of the Markdown fence when typing a potential closer', () => {
    const source = '```js\nconst n = 1;\n```\n\n尾部';
    expect(() => apply(source, '代码\n  ``` \t\n尾部')).toThrow('提前闭合');
    expect(apply(source, '代码\n    ```\n~~~')).toBe('```js\n代码\n    ```\n~~~\n```\n\n尾部');
  });

  it('never uses a nested, Mermaid, indented, oversize or unclosed block as a target', () => {
    const source = '> ```js\n> quote\n> ```\n\n    indented\n\n```MERMAID\ngraph LR\n```\n\n' +
      '```js\n' + 'x'.repeat(16384) + '\n```\n\n```js\nunclosed';
    expect(queryMarkdownCodeBodies(source)).toEqual([]);
  });

  it('keeps CRLF and UTF-16 pairs indivisible in the minimal typing change', () => {
    const source = '```js\r\n😀\r\n行\r\n```';
    expect(apply(source, '😃\n内\n行')).toBe('```js\r\n😃\r\n内\r\n行\r\n```');
  });
});
