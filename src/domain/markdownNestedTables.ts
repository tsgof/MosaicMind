import type { Nodes, Root, Table } from 'mdast';

/** The root table API is frozen. Nested cell targets are discovered separately,
 * by parent type, without promoting arbitrary directive or list contents. */
export function findNestedMarkdownTable(root: Root, offset: number): Table | undefined {
  function find(node: Nodes): Table | undefined {
    if (node.type !== 'root' && node.type !== 'blockquote' && node.type !== 'footnoteDefinition') return;
    for (const child of node.children) {
      if (node.type !== 'root' && child.type === 'table' && child.position?.start.offset === offset) return child;
      const start = child.position?.start.offset, end = child.position?.end.offset;
      if (start !== undefined && end !== undefined && start <= offset && offset < end) {
        const nested = find(child);
        if (nested) return nested;
      }
    }
  }
  return find(root);
}

export const visualTableSourceLimit = 262144;
