import type { Root } from 'mdast';
import { findNestedMarkdownTable } from '../domain/markdownNestedTables';
import type { Element } from 'hast';
import { mathStyle, mathSvgAttributes } from '../services/markdownMath';

export function previewExtraProps({ tagName, properties }: Element, inMath: boolean) {
  if (!inMath) {
    if (tagName !== 'th' && tagName !== 'td') return {};
    return { align: properties.align, rowSpan: properties.rowSpan, colSpan: properties.colSpan,
      'data-table-column': properties.dataTableColumn };
  }
  return {
    style: Object.fromEntries(Object.entries(mathStyle(properties.style) ?? {}).map(([name, value]) => [
      name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()), value,
    ])),
    ...Object.fromEntries(mathSvgAttributes.filter(name => properties[name] !== undefined).map(name => [name, properties[name]])),
  };
}

export function previewTableKind(ast: Root, node: Element) {
  const offset = node.position?.start.offset;
  if (offset === undefined) return;
  if (ast.children.some(child => child.type === 'table' && child.position?.start.offset === offset)) return 'top';
  if (findNestedMarkdownTable(ast, offset)) return 'nested';
}

export function isPreviewTapd(ast: Root, node: Element) {
  return node.tagName === 'p' && node.position?.start.offset !== undefined && node.children[0]?.type === 'text' &&
    /^\|\|[^\n]+\|\|(?:\n|$)/u.test(node.children[0].value) &&
    ast.children.some(child => child.type === 'paragraph' && child.position?.start.offset === node.position?.start.offset);
}
