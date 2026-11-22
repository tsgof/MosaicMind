import type { RootContent } from 'hast';
import { describe, expect, it } from 'vitest';
import { formulaCopyLimit, markdownFormulaSources } from './markdownFormulaSource';
import { analyzeMarkdown } from './markdownPipeline';

describe('formula source for the preview', () => {
  it('matches rendered math to exact UTF-16 parser ranges, not visible KaTeX text', () => {
    const source = '🎵 $x^2$ then $x^2$.\r\n\r\n> $$ meta\r\n> \\frac{1}{2}  \\%\r\n> a & b\r\n> $$\r\n\r\n$\\unknown{a & b}$ `code $skip$`';
    const { ast, tree } = analyzeMarkdown(source);
    const targets = [...markdownFormulaSources(ast, source).values()];
    const rendered: [number | undefined, number | undefined][] = [];
    function visit(node: RootContent) {
      if (node.type !== 'element') return;
      if (node.properties.role === 'math') rendered.push([node.position?.start.offset, node.position?.end.offset]);
      node.children.forEach(visit);
    }
    tree.children.forEach(visit);
    expect(rendered).toEqual(targets.map(({ from, to }) => [from, to]));
    expect(targets.map(({ from, to, latex }) => [source.slice(from, to), latex])).toEqual([
      ['$x^2$', 'x^2'], ['$x^2$', 'x^2'],
      ['$$ meta\r\n> \\frac{1}{2}  \\%\r\n> a & b\r\n> $$', '\\frac{1}{2}  \\%\r\na & b'],
      ['$\\unknown{a & b}$', '\\unknown{a & b}'],
    ]);
    expect(targets.map(target => target.displayMode)).toEqual([false, false, true, false]);
    expect(targets[0]?.from).not.toBe(targets[1]?.from);
  });

  it('rejects a clipped or oversized payload and does not mistake inline code for a formula', () => {
    const limit = 'x'.repeat(formulaCopyLimit);
    const source = `$${limit}$ $${limit}y$ \`$x$\``;
    const { ast } = analyzeMarkdown(source, 'references');
    expect([...markdownFormulaSources(ast, source).values()]).toEqual([{ from: 0, to: formulaCopyLimit + 2, latex: limit, displayMode: false }]);
    expect(markdownFormulaSources(ast, source.slice(0, formulaCopyLimit + 1)).size).toBe(0);
  });
});
