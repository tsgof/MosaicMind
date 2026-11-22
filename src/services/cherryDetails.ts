import type { Heading, Root } from 'mdast';
import type { ContainerDirective } from 'mdast-util-directive';

interface Marker { from: number; to: number; line: number; kind: 'start' | 'item' | 'end'; open: boolean; prefixEnd: number }
interface Group { headings: Marker[]; end: Marker }

function groupsIn(source: string, ast: Root): Group[] {
  const groups: Group[] = [];
  // Do not interpret marker-shaped text inside code, HTML, tables, math,
  // directives, list items or other existing block containers.
  let blockIndex = 0;
  let headings: Marker[] = [];
  const bom = source.startsWith('\ufeff') ? 1 : 0;
  const lines = /^( {0,3})(\+\+\+(?:-)?|\+\+(?:-)?)(?:[ \t]+([^\r\n]*))?(?=\r?$|\r)/gm;
  for (const match of source.slice(bom).matchAll(lines)) {
    const line = match.index + bom;
    const from = line + match[1]!.length;
    const to = line + match[0].length;
    const token = match[2]!, title = match[3]?.trim();
    if (!title && token !== '+++') continue;
    while ((ast.children[blockIndex]?.position?.end.offset ?? Infinity) + bom <= from) blockIndex++;
    const block = ast.children[blockIndex];
    const kind = !title ? 'end' : token.startsWith('+++') ? 'start' : 'item';
    // A column-one closing/item marker may look like a lazy continuation of
    // the preceding list, quote or table until the marker is masked.
    const lazy = headings.length && from === line && kind !== 'start' &&
      (block?.type === 'list' || block?.type === 'blockquote' || block?.type === 'table');
    if (block && block.type !== 'paragraph' && !lazy && (block.position?.start.offset ?? Infinity) + bom <= from) continue;
    const marker: Marker = { from, to, line, kind, open: token.endsWith('-'), prefixEnd: from + token.length };
    if (kind === 'start') headings = [marker];
    if (kind === 'item' && headings.length) headings.push(marker);
    if (kind === 'end' && headings.length) { groups.push({ headings, end: marker }); headings = []; }
  }
  return groups;
}

function detail(name: string, tag: string, children: Root['children'], position: ContainerDirective['position'], hProperties: NonNullable<ContainerDirective['data']>['hProperties'] = {}): ContainerDirective {
  return { type: 'containerDirective', name, children: children as ContainerDirective['children'], position, data: { hName: tag, hProperties } };
}

/** Cherry 0.11.13 plus-delimited details, without its raw HTML entry point.
 * Mask delimiters only in derived input. Parsing the whole document together
 * preserves source positions, reference links, footnotes and nested body blocks. */
export function parseCherryDetails(source: string, parse: (value: string) => Root): Root {
  const original = parse(source);
  if (!source.includes('+++')) return original;
  const groups = groupsIn(source, original);
  if (!groups.length) return original;
  const fragments: string[] = [];
  let offset = 0;
  for (const { headings, end } of groups) {
    for (const marker of [...headings, end]) {
      fragments.push(source.slice(offset, marker.from));
      const next = marker.kind === 'end' ? marker.to : marker.prefixEnd;
      fragments.push('#' + ' '.repeat(next - marker.from - 1));
      offset = next;
    }
  }
  fragments.push(source.slice(offset));
  const tree = parse(fragments.join(''));
  const children: Root['children'] = [];
  const bom = source.startsWith('\ufeff') ? 1 : 0;
  const start = (node: Root['children'][number] | undefined) => (node?.position?.start.offset ?? Infinity) + bom;
  let index = 0;
  for (const { headings, end } of groups) {
    while (start(tree.children[index]) < headings[0]!.from) children.push(tree.children[index++]!);
    const entries: ContainerDirective[] = [];
    for (const [i, marker] of headings.entries()) {
      const title = tree.children[index] as Heading | undefined;
      if (title?.type !== 'heading' || start(title) !== marker.from || !title.position) return original;
      index++;
      const body: Root['children'] = [];
      const next = headings[i + 1]?.from ?? end.from;
      while (start(tree.children[index]) < next) body.push(tree.children[index++]!);
      const position = { start: { ...title.position.start }, end: { ...(body.at(-1)?.position?.end ?? title.position.end) } };
      entries.push(detail('cherry-detail-item', 'details', [
        { type: 'paragraph', children: title.children, position: title.position, data: { hName: 'summary' } },
        detail('cherry-detail-body', 'div', body, undefined, { className: ['cherry-detail-body'] }),
      ], position, marker.open ? { open: true } : {}));
    }
    const closing = tree.children[index];
    if (closing?.type !== 'heading' || start(closing) !== end.from || !closing.position) return original;
    index++;
    const first = { ...entries[0]!.position!.start };
    const close = { ...closing.position.end, column: end.to - end.line + 1, offset: end.to - bom };
    children.push(detail('cherry-detail', 'div', entries, { start: first, end: close }, {
      className: ['cherry-detail', entries.length === 1 ? 'cherry-detail__single' : 'cherry-detail__multiple'],
    }));
  }
  children.push(...tree.children.slice(index));
  return { ...tree, children };
}

export function isCherryDetail(node: Root['children'][number]): node is ContainerDirective {
  return node.type === 'containerDirective' && !!node.data?.hName && (
    node.name === 'cherry-detail' || node.name === 'cherry-detail-item' || node.name === 'cherry-detail-body'
  );
}
