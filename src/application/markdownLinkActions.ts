import { parser } from '@lezer/markdown';
import type { Link, Nodes } from 'mdast';
import { z } from 'zod';
import { externalMarkdownUrl } from '../services/markdownLinks';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';

const offset = z.number().int().nonnegative();
export const linkActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('set'), url: z.string().min(1).max(4096) }),
  z.strictObject({ kind: z.literal('unlink') }),
]);
export const linkPlanSchema = z.strictObject({
  source: z.string().max(262144),
  linkFrom: offset,
  action: linkActionSchema,
});
export type MarkdownLinkAction = z.infer<typeof linkActionSchema>;

function parse(source: string) {
  if (source.length > 262144) throw new Error('链接编辑支持不超过262144个 UTF-16 单元的文档，较大文档请使用源码。');
  return analyzeMarkdown(source, 'references').ast;
}

function linkNodes(tree: Nodes) {
  const links: Link[] = [];
  const visit = (node: Nodes) => {
    if (node.type === 'link') links.push(node);
    if (
      node.type === 'textDirective' ||
      node.type === 'leafDirective' ||
      (node.type === 'containerDirective' && !node.data?.hName)
    )
      return;
    if ('children' in node) node.children.forEach(visit);
  };
  visit(tree);
  return links;
}

// mdast establishes the real instance and URL; the existing Lezer parser only
// supplies exact punctuation boundaries, never serializes the label or title.
function inlineLink(source: string, link: Link) {
  const from = link.position?.start.offset,
    to = link.position?.end.offset;
  const url = externalMarkdownUrl(link.url);
  if (from === undefined || to === undefined || !url || url.length > 4096) return null;
  const original = source.slice(from, to);
  if (!original.startsWith('[') || /[\r\n]/u.test(original)) return null;
  const node = parser.parse(original).topNode.firstChild?.firstChild;
  if (node?.name !== 'Link' || node.from !== 0 || node.to !== original.length) return null;
  const marks = node.getChildren('LinkMark'),
    destination = node.getChild('URL');
  if (marks.length !== 4 || !destination || original[marks[1]!.from] !== ']' || original[marks[2]!.from] !== '(')
    return null;
  return {
    from,
    to,
    url,
    labelTo: from + marks[1]!.from,
    urlFrom: from + destination.from,
    urlTo: from + destination.to,
  };
}
function query(source: string, tree: Nodes) {
  return linkNodes(tree).flatMap((link) => {
    const target = inlineLink(source, link);
    return target ? [target] : [];
  });
}
export function queryMarkdownLinks(source: string) {
  return query(source, parse(source));
}

type Shape = { type: string; value?: unknown; [key: string]: unknown };
// Validate derived trees only. Dropping the brackets can expose a heading,
// list, autolink or adjacent inline markup; in those cases leave source intact.
function linkShape(node: Nodes, change?: { from: number; url: string | null }): Shape[] {
  const { position, ...props } = node;
  const selected = node.type === 'link' && position?.start.offset === change?.from && !!change;
  if (!('children' in node)) return [props];
  const children: Shape[] = [];
  for (const child of node.children) {
    for (const next of linkShape(child, change)) {
      const prev = children.at(-1);
      if (prev?.type === 'text' && next.type === 'text') prev.value = String(prev.value) + String(next.value);
      else children.push(next);
    }
  }
  if (selected && !change.url) return children;
  return [{ ...props, children, ...(selected ? { url: change.url } : {}) }];
}
function markdownDestination(url: string) {
  return `<${url.replaceAll('&', '&amp;').replaceAll('<', '%3C').replaceAll('>', '%3E')}>`;
}

function intersectsLink(node: Nodes, from: number, to: number, selectedUrl?: string): boolean {
  if (node.type === 'link' || node.type === 'linkReference') {
    const start = node.position?.start.offset, end = node.position?.end.offset;
    if (selectedUrl && node.type === 'link' && start === from && end === to && externalMarkdownUrl(node.url) === selectedUrl)
      return false;
    if (start !== undefined && end !== undefined && (from === to ? start < from && from < end : start < to && from < end)) return true;
  }
  return 'children' in node && node.children.some(child => intersectsLink(child, from, to, selectedUrl));
}

export function planMarkdownLink(input: z.infer<typeof linkPlanSchema>): SourcePatch[] {
  const { source, linkFrom, action } = linkPlanSchema.parse(input);
  const tree = parse(source);
  const target = query(source, tree).find((item) => item.from === linkFrom);
  if (!target) throw new Error('只支持当前快照中的单行 HTTP/HTTPS 行内链接；引用链接与自动链接请使用源码。');
  const url = action.kind === 'set' ? externalMarkdownUrl(action.url) : null;
  if (action.kind === 'set' && !url) throw new Error('请填写不含凭据的有效 HTTP/HTTPS 地址。');
  if (url === target.url) throw new Error('链接地址没有改变。');
  const from = url ? target.urlFrom : target.from,
    to = url ? target.urlTo : target.to;
  const insert = url
    ? markdownDestination(url)
    : source.slice(from + 1, target.labelTo);
  const patch = { from, to, expected: source.slice(from, to), insert };
  validateSourcePatches(source, [patch]);
  const next = source.slice(0, from) + insert + source.slice(to);
  if (JSON.stringify(linkShape(tree, { from: target.from, url })) !== JSON.stringify(linkShape(parse(next)))) {
    throw new Error('当前链接语法不能安全调整，请使用源码。');
  }
  return [patch];
}

/** Confirmed link insertion uses a local source patch, never the v1 example-link command. */
export function planMarkdownLinkInsertion(source: string, from: number, to: number, address: string): SourcePatch[] {
  const url = externalMarkdownUrl(address.trim());
  if (!url || url.length > 4096) throw new Error('请输入有效的 HTTP/HTTPS 链接地址。');
  const text = source.slice(from, to);
  if (from !== to && (!text.trim() || /[\r\n]/u.test(text))) throw new Error('请选择同一行内的链接文字。');
  const insert = `[${text || '链接文字'}](${markdownDestination(url)})`;
  const patches = [{ from, to, expected: text, insert }];
  validateSourcePatches(source, patches);
  const original = parse(source);
  if (intersectsLink(original, from, to)) throw new Error('不能在已有链接内插入链接，请修改原链接或编辑源码。');
  const updated = parse(source.slice(0, from) + insert + source.slice(to));
  const target = linkNodes(updated).find(node => node.position?.start.offset === from && node.position?.end.offset === from + insert.length);
  if (!target || target.url !== url || (text && JSON.stringify(linkShape(original)) !== JSON.stringify(linkShape(updated, { from, url: null }))))
    throw new Error('此处无法无损插入链接，请换一个选区或编辑源码。');
  return patches;
}

/** Cherry's immediate template is separate from confirmed URL editing and frozen format v1. */
export function planMarkdownLinkTemplate(source: string, from: number, to: number): SourcePatch {
  const text = source.slice(from, to);
  if (text && (!text.trim() || /[\r\n]/u.test(text))) throw new Error('请选择同一行内的链接文字。');
  const selectedUrl = externalMarkdownUrl(text);
  if (selectedUrl && selectedUrl.length > 4096) throw new Error('链接地址过长。');
  const address = selectedUrl ? text : 'http://url.com';
  const destination = /[()<> &]/u.test(address) ? markdownDestination(selectedUrl ?? address) : address;
  const link = `[${selectedUrl || !text ? '超链接' : text}](${destination})`;
  const insert = link + (selectedUrl ? '' : ' ');
  const patch = { from, to, expected: text, insert };
  validateSourcePatches(source, [patch]);
  if (intersectsLink(parse(source), from, to, selectedUrl ?? undefined))
    throw new Error('不能在已有链接内插入链接，请修改原链接或编辑源码。');
  const updated = parse(source.slice(0, from) + insert + source.slice(to));
  const target = linkNodes(updated).find(node => node.position?.start.offset === from && node.position?.end.offset === from + link.length);
  if (!target || externalMarkdownUrl(target.url) !== externalMarkdownUrl(address))
    throw new Error('此处无法安全插入链接模板，请换一个选区或编辑源码。');
  return patch;
}
