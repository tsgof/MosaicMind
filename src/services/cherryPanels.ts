import { cherryTimelineClass, timeline, timelineItemHead, timelineLabel, timelineStatusLabel, timelineText } from './cherryTimeline';
export { cherryTimelineClass } from './cherryTimeline';
import type { Root } from 'mdast';
import type { ContainerDirective } from 'mdast-util-directive';

export const cherryTabClasses = { group: 'cherry-tabs', item: 'cherry-tab-item', title: 'cherry-tab-title' } as const;
export const cherryColumnClasses = { group: 'cherry-panel-cols', item: 'cherry-panel--col' } as const;
export const cherryColumnCountClass = /^cherry-panel-cols__([2-9]|10)cols$/u;
const alignments = { left: 'left', l: 'left', center: 'center', c: 'center', right: 'right', r: 'right', justify: 'justify', j: 'justify' } as const;
const maxTabs = 10;
type Block = Root['children'][number];
type Panel = 'tabs' | 'cols' | '2cols' | '3cols' | 'timeline';
interface Marker { from: number; to: number; line: number; kind: 'open' | 'tab' | 'column' | 'close'; panel?: Panel; align?: string | undefined; textAt?: number; timelineHead?: ReturnType<typeof timelineItemHead> }
interface Group { open: Marker; close: Marker; separators: Marker[] }
const start = (node: Block | undefined) => node?.position?.start.offset ?? Infinity;
const end = (node: Block | undefined) => node?.position?.end.offset ?? Infinity;

function container(name: string, children: Block[], position: ContainerDirective['position'],
  hProperties: NonNullable<ContainerDirective['data']>['hProperties'] = { className: [name] }): ContainerDirective {
  return { type: 'containerDirective', name, children: children as ContainerDirective['children'], position, data: { hName: 'div', hProperties } };
}

export function isCherryTabContainer(node: Block): node is ContainerDirective {
  return node.type === 'containerDirective' && node.data?.hName === 'div' && (node.name === cherryTabClasses.group || node.name === cherryTabClasses.item);
}
export function isCherryColumnContainer(node: Block): node is ContainerDirective {
  return node.type === 'containerDirective' && node.data?.hName === 'div' && (node.name === cherryColumnClasses.group || node.name === cherryColumnClasses.item);
}

export function isCherryPanelContainer(node: Block): node is ContainerDirective {
  return (node.type === 'containerDirective' && node.data?.hName === 'div' && cherryTimelineClass.test(node.name)) ||
    isCherryTabContainer(node) || isCherryColumnContainer(node);
}

function mask(source: string, markers: readonly Marker[], bom: number) {
  const fragments: string[] = [];
  let cursor = 0;
  for (const marker of markers) {
    const from = marker.from + bom, to = marker.to + bom;
    const keepFrom = marker.textAt === undefined ? to : marker.textAt + bom;
    fragments.push(source.slice(cursor, from), '#', ' '.repeat(keepFrom - from - 1), source.slice(keepFrom, to));
    cursor = to;
  }
  return fragments.join('') + source.slice(cursor);
}

function groupsIn(source: string, markers: readonly Marker[], ast: Root, bom: number) {
  const groups: Group[] = [];
  let open: Marker | undefined, separators: Marker[] = [], depth = 0, blocked = false, blockIndex = 0;
  for (const marker of markers) {
    while (end(ast.children[blockIndex]) <= marker.from) blockIndex++;
    const block = ast.children[blockIndex];
    const lazy = marker.line === marker.from && (block?.type === 'list' || block?.type === 'blockquote' || block?.type === 'table');
    if (marker.kind === 'open') {
      if (block?.type !== 'heading' || start(block) !== marker.from) continue;
      if (open) { depth++; blocked = true; }
      else { open = marker; separators = []; depth = 0; blocked = false; }
      continue;
    }
    if (!open || (start(block) <= marker.from && block?.type !== 'paragraph' && !lazy)) continue;
    if (marker.kind === 'close') {
      if (depth) { depth--; continue; }
      const valid = open.panel === 'tabs' ? separators.length > 0 && separators.length <= maxTabs
        : open.panel !== 'timeline' || separators.length > 0;
      if (!blocked && valid) groups.push({ open, close: marker, separators });
      open = undefined;
    } else if (marker.kind === 'tab' && (open.panel === 'tabs' || open.panel === 'timeline') || marker.kind === 'column' && open.panel !== 'tabs') {
      if ((open.panel === 'tabs' || open.panel === 'timeline') && !separators.length && source.slice(open.to + bom, marker.from + bom).trim()) blocked = true;
      // Fixed legacy aliases keep extra separators literal in their last column.
      if (open.panel === '2cols' && separators.length === 1 || open.panel === '3cols' && separators.length === 2) continue;
      if (open.panel === 'timeline') {
        const from = marker.from + bom;
        const line = /^[^\r\n]*/u.exec(source.slice(from))![0];
        const head = timelineItemHead(line.slice(2));
        separators.push({ ...marker, to: marker.from + line.length, textAt: marker.from + 2 + head.titleAt, timelineHead: head });
      } else separators.push(marker);
    }
  }
  return groups;
}

/** Mask only delimiters in derived input, leaving Markdown blocks, document-wide
 * definitions and all original UTF-16 offsets in the same parse tree. */
export function parseCherryPanels(source: string, parse: (value: string) => Root): Root {
  if (!/:::[ \t]*(?:tabs|timeline|(?:[23])?cols)/iu.test(source)) return parse(source);
  const bom = Number(source.startsWith('\ufeff'));
  const markers: Marker[] = [];
  const tokens = /(^|\r\n|\r|\n)( {0,3})(:::(?:tabs|[ \t]*(?:[23])?cols(?:[ \t]+(?:left|right|center|justify|l|r|c|j))?)[ \t]*(?=\r|\n|$)|:::[ \t]*timeline(?:[ \t]+[^\r\n]*)?(?=\r|\n|$)|:::[ \t]*(?=\r|\n|$)|::[ \t]*(?=\r|\n|$)|::[ \t]+(?=[^\r\n]*[^\s])[^\r\n]*)/giu;
  for (const match of source.slice(bom).matchAll(tokens)) {
    const line = match.index + match[1]!.length, from = line + match[2]!.length, token = match[3]!;
    const [panel, align] = token.slice(3).trim().toLowerCase().split(/\s+/) as [Panel | '', keyof typeof alignments | undefined];
    const kind = token.startsWith(':::') ? panel ? 'open' : 'close' : token.trim() === '::' ? 'column' : 'tab';
    const timelineOpening = panel === 'timeline' ? /^:::[ \t]*timeline[ \t]*/iu.exec(token) : null;
    markers.push({ ...(timelineOpening ? { textAt: from + timelineOpening[0].length } : {}), from, to: from + (kind === 'tab' ? 2 : token.length), line, kind, ...(kind === 'open' && panel ? { panel, align: align && alignments[align] } : {}) });
  }
  const openers = markers.filter(marker => marker.kind === 'open');
  if (!openers.length) return parse(source);
  const groups = groupsIn(source, markers, parse(mask(source, openers, bom)), bom);
  if (!groups.length) return parse(source);
  const tree = parse(mask(source, groups.flatMap(({ open, close, separators }) => [open, ...separators, close]), bom));
  const children: Block[] = [];
  let index = 0;
  const takeMarker = (marker: Marker) => {
    const node = tree.children[index++];
    return node?.type === 'heading' && start(node) === marker.from && node.position ? node : undefined;
  };
  for (const { open, close, separators } of groups) {
    while (start(tree.children[index]) < open.from) children.push(tree.children[index++]!);
    const opening = takeMarker(open);
    if (!opening?.position) return parse(source);
    const tabs = open.panel === 'tabs', isTimeline = open.panel === 'timeline', items: ContainerDirective[] = [];
    const entries = tabs || isTimeline ? separators : [open, ...separators];
    for (const [i, marker] of entries.entries()) {
      const heading = !tabs && !isTimeline && i === 0 ? opening : takeMarker(marker);
      if (!heading?.position || tabs && !heading.children.length) return parse(source);
      const body: Block[] = [];
      while (start(tree.children[index]) < (entries[i + 1]?.from ?? close.from)) body.push(tree.children[index++]!);
      if (tabs) body.unshift({ type: 'paragraph', children: heading.children, position: heading.position, data: { hProperties: { className: [cherryTabClasses.title] } } });
      const itemPosition = { start: { ...heading.position.start }, end: { ...(body.at(-1)?.position?.end ?? heading.position.end) } };
      if (isTimeline && marker.timelineHead) {
        const { status, token } = marker.timelineHead;
        const content: Block[] = [timelineText(timelineStatusLabel(status), 'sr-only')];
        if (token) content.push(timelineText(token, timeline.time));
        if (heading.children.length) content.push(timelineLabel(heading, timeline.title));
        if (body.length) content.push(container(timeline.desc, body, undefined));
        items.push(container(timeline.item, [container(timeline.node, [], undefined), container(timeline.content, content, undefined)],
          itemPosition, { className: [timeline.item, `${timeline.item}__${status}`] }));
      } else items.push(container(tabs ? cherryTabClasses.item : cherryColumnClasses.item, body, itemPosition));
    }
    const closing = takeMarker(close);
    if (!closing?.position) return parse(source);
    const position = { start: { ...opening.position.start }, end: { ...closing.position.end, offset: close.to, column: close.to - close.line + 1 } };
    if (isTimeline) children.push(container(timeline.group, [
      ...(opening.children.length ? [timelineLabel(opening, timeline.header)] : []), container(timeline.body, items, undefined),
    ], position, { className: [timeline.group, timeline.vertical] }));
    else if (tabs) children.push(container(cherryTabClasses.group, items, position));
    else {
      const fixed = open.panel === '2cols' ? 2 : open.panel === '3cols' ? 3 : 0;
      if (!fixed) while (items.length > 1 && !items.at(-1)?.children.length) items.pop();
      while (items.length < fixed) items.push(container(cherryColumnClasses.item, [], undefined));
      const count = `${cherryColumnClasses.group}__${items.length}cols`;
      children.push(container(cherryColumnClasses.group, items, position, {
        className: [cherryColumnClasses.group, ...(cherryColumnCountClass.test(count) ? [count] : [])],
        ...(open.align ? { dataCherryAlign: open.align } : {}),
      }));
    }
  }
  return { ...tree, children: [...children, ...tree.children.slice(index)] };
}
