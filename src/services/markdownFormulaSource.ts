import type { Nodes, Root } from 'mdast';

export const formulaCopyLimit = 16_384;
export type MarkdownFormulaSource = { from: number; to: number; latex: string; displayMode: boolean };

/** Use the math parser's payload, not rendered glyphs, HTML, or inferred delimiters.
 * The range includes Markdown syntax and distinguishes otherwise identical formulas. */
export function markdownFormulaSources(ast: Root, source: string) {
  const targets = new Map<number, MarkdownFormulaSource>();
  function visit(node: Nodes) {
    if (node.type === 'inlineMath' || node.type === 'math') {
      const from = node.position?.start.offset, to = node.position?.end.offset;
      if (from !== undefined && to !== undefined && from >= 0 && to > from && to <= source.length &&
        source[from] === '$' && node.value.length > 0 && node.value.length <= formulaCopyLimit) {
        targets.set(from, { from, to, latex: node.value, displayMode: node.type === 'math' });
      }
    } else if ('children' in node) node.children.forEach(visit);
  }
  visit(ast);
  return targets;
}
