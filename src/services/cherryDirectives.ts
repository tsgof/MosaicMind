import type { Root, Nodes } from 'mdast';

const aligns = new Set(['left', 'center', 'right', 'justify']);
const panels: Record<string, string> = { primary: 'note', info: 'note', tip: 'tip', success: 'tip', warning: 'warning', danger: 'caution' };
/** remark-directive supplies block boundaries and nested Markdown, never raw HTML. */
export function remarkCherryDirectives() {
  return (tree: Root) => {
    const visit = (node: Nodes) => {
      if (node.type === 'containerDirective') {
        const align = aligns.has(node.name) ? node.name : undefined;
        const panel = panels[node.name];
        // Unknown directives are rendered from their exact source by the host.
        if (align || panel) node.data = { ...node.data, hName: align ? 'div' : 'aside', hProperties: {
          className: align ? ['cherry-align'] : ['markdown-alert', `markdown-alert-${panel}`],
          ...(align ? { dataCherryAlign: align } : {}),
        } };
      }
      if ('children' in node) node.children.forEach(visit);
    };
    visit(tree);
  };
}
