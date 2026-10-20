import { describe, expect, it } from 'vitest';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { TreeFragment, type Tree } from '@lezer/common';
import { markdownPlainRuns } from './markdownPlainRuns';

const parser = markdown({ base: markdownLanguage }).language.parser;
const optimized = markdown({ base: markdownLanguage, extensions: markdownPlainRuns }).language.parser;
const nodes = (tree: Tree) => {
  const result: [string, number, number][] = [];
  tree.iterate({ enter: node => { result.push([node.name, node.from, node.to]); } });
  return result;
};
const paragraph = '超长段落中文 English 🧩 e\u0301  \ufeff'.repeat(900);
describe('whole plain inline section fast path', () => {
  it.each([
    paragraph, '# ' + paragraph, '> ' + paragraph, '- ' + paragraph,
    ...['\\\n', '  \n', '`code`', '**bold**', '_em_', '&amp;', '<https://example.com>', '<b>x</b>', '[ref][later]', '![图][later]', '~~strike~~', '~sub~', '^super^', ':smile:', 'www.example.com', 'https://example.com', 'user@example.com'].map(marker => paragraph + marker + '\n\n[later]: https://example.com\n'),
    '| header | second |\n| --- | --- |\n| ' + paragraph + ' | text |\n',
    '```md\n' + paragraph + '\n```\n',
    paragraph + '*未完成 [x](\n',
  ])('preserves every syntax node and UTF-16 position: case %#', source => {
    expect(nodes(optimized.parse(source))).toEqual(nodes(parser.parse(source)));
  });

  it('invalidates reused plain sections when a syntax marker is inserted and when it is removed', () => {
    let source = paragraph, tree = optimized.parse(source);
    for (const insert of [' *x* ', ' [x](https://example.com) ', '\n\n> 跨块\n', '']) {
      const at = 16380, next = paragraph.slice(0, at) + insert + paragraph.slice(at);
      const oldInsertLength = source.length - paragraph.length;
      const fragments = TreeFragment.applyChanges(TreeFragment.addTree(tree), [{ fromA: at, toA: at + oldInsertLength, fromB: at, toB: at + insert.length }]);
      tree = optimized.parse(next, fragments); source = next;
      expect(nodes(tree)).toEqual(nodes(parser.parse(next)));
    }
  });
});
