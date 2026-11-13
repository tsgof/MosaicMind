import type { Root, Element, RootContent } from 'hast';
import type { MarkdownDerived, OutlineEntry } from '../editor/markdownDerived';

// Cherry 0.11.11 / Apache-2.0 Toc syntax, adapted to the existing safe HAST
// pipeline. No upstream HTML parser or second source serialization is introduced.
export const tocMarker = /^(?:\[toc\]|\[\[toc\]\]|【【toc】】)$/i;
export const headingId = (offset: number) => `markdown-preview-heading-${offset}`;
export function tocBlocks(derived: MarkdownDerived, source: string) {
  return derived.blocks.filter(block => block.type === 'paragraph' && tocMarker.test(source.slice(block.start, block.end).trim()));
}
function element(tagName: string, children: Element['children'] = [], properties: Element['properties'] = {}): Element {
  return { type: 'element', tagName, properties, children };
}
function tocList(outline: readonly OutlineEntry[]): Element {
  const root = element('ul');
  const stack: { depth: number; item: Element; list: Element }[] = [];
  for (const entry of outline) {
    while (stack.length && stack.at(-1)!.depth >= entry.depth) stack.pop();
    const parent = stack.at(-1);
    const list = parent ? parent.list : root;
    const nested = element('ul');
    const item = element('li', [element('a', [{ type: 'text', value: entry.text }], { href: `#${headingId(entry.start)}` })]);
    list.children.push(item);
    // A list belongs to the preceding actual heading, even for skipped levels.
    if (parent && !parent.item.children.includes(list)) parent.item.children.push(list);
    stack.push({ depth: entry.depth, item, list: nested });
  }
  return root;
}
export function renderMarkdownToc(tree: Root, derived: MarkdownDerived, source: string) {
  const markers = new Set(tocBlocks(derived, source).map(block => block.start));
  const headings = new Set(derived.outline.map(entry => entry.start));
  function visit(node: RootContent) {
    if (node.type !== 'element') return;
    const offset = node.position?.start.offset;
    if (/^h[1-6]$/.test(node.tagName) && offset !== undefined && headings.has(offset)) node.properties.id = headingId(offset);
    if (node.tagName === 'p' && offset !== undefined && markers.has(offset)) {
      node.tagName = 'nav'; node.properties = { className: ['markdown-auto-toc'], ariaLabel: '自动目录' };
      node.children = [element('p', [{ type: 'text', value: '目录' }]), derived.outline.length ? tocList(derived.outline) : element('p', [{ type: 'text', value: '正文没有标题。' }])];
      return;
    }
    node.children.forEach(visit);
  }
  tree.children.forEach(visit);
}
