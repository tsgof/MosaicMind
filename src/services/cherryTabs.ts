import type { Heading, Root } from 'mdast';
import type { ContainerDirective } from 'mdast-util-directive';

export const cherryTabClasses = { group: 'cherry-tabs', item: 'cherry-tab-item', title: 'cherry-tab-title' } as const;
const maxTabs = 10; // Same number of visible panels supported by Cherry 0.11.13 CSS.
type Block = Root['children'][number];
interface Marker { from: number; to: number; line: number; kind: 'open' | 'tab' | 'close' }
interface Group { bounds: [Marker, Marker]; tabs: Marker[] }
const start = (node: Block | undefined) => node?.position?.start.offset ?? Infinity;
const end = (node: Block | undefined) => node?.position?.end.offset ?? Infinity;

function container(name: string, children: ContainerDirective['children'], position?: ContainerDirective['position']): ContainerDirective {
  return { type: 'containerDirective', name, children, position, data: { hName: 'div', hProperties: { className: [name] } } };
}

export function isCherryTabContainer(node: Block): node is ContainerDirective {
  return node.type === 'containerDirective' && node.data?.hName === 'div' && (node.name === cherryTabClasses.group || node.name === cherryTabClasses.item);
}

function mask(source: string, markers: readonly Marker[], bom: number) {
  const fragments: string[] = [];
  let cursor = 0;
  for (const marker of markers) {
    const from = marker.from + bom, to = marker.to + bom;
    fragments.push(source.slice(cursor, from), '#', ' '.repeat(to - from - 1));
    cursor = to;
  }
  return fragments.join('') + source.slice(cursor);
}

function groupsIn(source: string, markers: readonly Marker[], ast: Root, bom: number) {
  const groups: Group[] = [];
  let open: Marker | undefined, tabs: Marker[] = [], blocked = false, blockIndex = 0;
  for (const marker of markers) {
    while (end(ast.children[blockIndex]) <= marker.from) blockIndex++;
    const block = ast.children[blockIndex];
    const kind = marker.kind;
    const lazy = marker.line === marker.from && (block?.type === 'list' || block?.type === 'blockquote' || block?.type === 'table');
    if (kind === 'open') {
      if (block?.type !== 'heading' || start(block) !== marker.from) continue;
      if (open) blocked = true;
      else { open = marker; tabs = []; blocked = false; }
      continue;
    }
    if (!open || (start(block) <= marker.from && block?.type !== 'paragraph' && !lazy)) continue;
    if (kind === 'tab') {
      if (!tabs.length && source.slice(open.to + bom, marker.from + bom).trim()) blocked = true;
      if (tabs.length <= maxTabs) tabs.push(marker);
    } else {
      if (!blocked && tabs.length && tabs.length <= maxTabs) groups.push({ bounds: [open, marker], tabs });
      open = undefined;
    }
  }
  return groups;
}

/** Cherry Panel's top-level :::tabs / :: title subset. Remark directives
 * can close on ::: inside a code fence. Probe with only openers masked so
 * ordinary Markdown recognizes such fences before selecting any closers.
 * All masks preserve offsets, line endings and document-scoped definitions. */
export function parseCherryTabs(source: string, parse: (value: string) => Root): Root {
  if (!source.includes(':::tabs')) return parse(source);
  const bom = Number(source.startsWith('\ufeff'));
  const markers: Marker[] = [];
  for (const match of source.slice(bom).matchAll(/(^|\r\n|\r|\n)( {0,3})(:::tabs[ \t]*(?=\r|\n|$)|:::[ \t]*(?=\r|\n|$)|::[ \t]+(?=[^\r\n]*[^\s])[^\r\n]*)/gu)) {
    const line = match.index + match[1]!.length;
    const from = line + match[2]!.length, token = match[3]!;
    const kind = token.startsWith(':::tabs') ? 'open' : token.startsWith(':::') ? 'close' : 'tab';
    markers.push({ from, to: from + (kind === 'tab' ? 2 : token.length), line, kind });
  }
  const openers = markers.filter(marker => marker.kind === 'open');
  if (!openers.length) return parse(source);
  const groups = groupsIn(source, markers, parse(mask(source, openers, bom)), bom);
  if (!groups.length) return parse(source);
  const tree = parse(mask(source, groups.flatMap(({ bounds, tabs }) => [bounds[0], ...tabs, bounds[1]]), bom));
  const children: Block[] = [];
  let index = 0;
  for (const { bounds: [open, close], tabs } of groups) {
    while (start(tree.children[index]) < open.from) children.push(tree.children[index++]!);
    const opening = tree.children[index++];
    if (opening?.type !== 'heading' || start(opening) !== open.from || !opening.position) return parse(source);
    const items: ContainerDirective[] = [];
    for (const [i, marker] of tabs.entries()) {
      const title = tree.children[index++] as Heading | undefined;
      if (title?.type !== 'heading' || start(title) !== marker.from || !title.position || !title.children.length) return parse(source);
      const body: Block[] = [];
      while (start(tree.children[index]) < (tabs[i + 1]?.from ?? close.from)) body.push(tree.children[index++]!);
      items.push(container(cherryTabClasses.item, [
        { type: 'paragraph', children: title.children, position: title.position, data: { hProperties: { className: [cherryTabClasses.title] } } },
        ...(body as ContainerDirective['children']),
      ], { start: { ...title.position.start }, end: { ...(body.at(-1)?.position?.end ?? title.position.end) } }));
    }
    const closing = tree.children[index++];
    if (closing?.type !== 'heading' || start(closing) !== close.from || !closing.position) return parse(source);
    children.push(container(cherryTabClasses.group, items, {
      start: { ...opening.position.start }, end: { ...closing.position.end, offset: close.to, column: close.to - close.line + 1 },
    }));
  }
  return { ...tree, children: [...children, ...tree.children.slice(index)] };
}
