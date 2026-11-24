import type { Element, Root, RootContent } from 'hast';
import type { LayoutTable, TableMergeRange } from './markdownTableLayout';

function elements(node: Element, names: string[]) {
  return node.children.filter((child): child is Element => child.type === 'element' && names.includes(child.tagName));
}

/** Apply only parser-verified spans to generated table elements, never raw HTML. */
export function projectTableLayouts(tree: Root, layouts: readonly LayoutTable[]) {
  const byTable = new Map(layouts.filter(entry => entry.marker).map(entry => [entry.table.position!.start.offset, entry]));
  if (!byTable.size) return;
  function visit(node: Root | RootContent) {
    if (!('children' in node)) return;
    if (node.type === 'element' && node.tagName === 'table') {
      const layout = byTable.get(node.position?.start.offset);
      if (layout?.ranges) applySpans(node, layout.ranges);
      else if (layout) node.properties.dataInvalidTableLayout = true;
    }
    node.children.forEach(visit);
  }
  visit(tree);
}

function applySpans(table: Element, ranges: readonly TableMergeRange[]) {
  const rows = elements(table, ['thead', 'tbody']).flatMap(section => elements(section, ['tr']));
  const grid = rows.map(row => elements(row, ['th', 'td']));
  const covered = new Set<Element>();
  for (const { top, bottom, left, right } of ranges) {
    const anchor = grid[top]?.[left];
    if (!anchor) return;
    anchor.properties.rowSpan = bottom - top + 1;
    anchor.properties.colSpan = right - left + 1;
    for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
      const cell = grid[row]?.[col];
      if (cell && cell !== anchor) covered.add(cell);
    }
  }
  rows.forEach((row, index) => {
    grid[index]!.forEach((cell, column) => { cell.properties.dataTableColumn = column; });
    row.children = row.children.filter(child => child.type !== 'element' || !covered.has(child));
  });
  table.properties.dataMergedTable = true;
}
