import type { Nodes, Root, TableCell } from 'mdast';

export const tableBreakMarker = '<br>';

// Only an exact, parsed <br> token inside a GFM cell becomes a hard break.
// Text, code, link destinations and arbitrary HTML never enter this path.
export function applyMarkdownTableBreaks(root: Root): void {
  function visit(node: Nodes, inCell = false): void {
    if (!('children' in node)) return;
    const cell = inCell || node.type === 'tableCell';
    // Treat the parent's children as the union only for this pass. An inline
    // HTML token and a break are both allowed in the same phrasing position.
    const children: Nodes[] = node.children;
    children.forEach((child, index) => {
      if (cell && child.type === 'html' && child.value === tableBreakMarker) {
        children[index] = { type: 'break', position: child.position };
      } else visit(child, cell);
    });
  }
  visit(root);
}

export function tableBreakOffsets(cell: TableCell, start: number): number[] {
  const offsets: number[] = [];
  function collect(node: Nodes): void {
    if (node.type === 'break' && node.position?.start.offset !== undefined) {
      offsets.push(node.position.start.offset - start);
    } else if ('children' in node) node.children.forEach(collect);
  }
  collect(cell);
  return offsets;
}
