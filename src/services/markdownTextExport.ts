import { isCherryPanelContainer } from './cherryPanels';
import { isCherryDetail } from './cherryDetails';
import type { RootContent as MarkdownNode } from 'mdast';

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const escapeXml = (s: string) => escapeHtml(s);

export const markdownText = (node: MarkdownNode): string =>
  (isCherryDetail(node) || isCherryPanelContainer(node)) ? node.children.map(markdownText).join('\n\n') :
  'value' in node
    ? String(node.value)
    : 'children' in node
      ? node.children.map((child) => markdownText(child as MarkdownNode)).join('')
      : node.type === 'break' ? '\n' : '';

export function rtf(s: string) {
  let out = '';
  for (const c of s) {
    const n = c.codePointAt(0)!;
    out +=
      c === '\\' || c === '{' || c === '}'
        ? `\\${c}`
        : c === '\n'
          ? '\\par\n'
          : n > 127
            ? Array.from(c, (unit) => {
                const value = unit.charCodeAt(0);
                return `\\u${value > 32767 ? value - 65536 : value}?`;
              }).join('')
            : c;
  }
  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Segoe UI;}}\\f0\n${out}}`;
}

export function latex(s: string) {
  return s.replace(
    /[\\&%$#_{}~^]/g,
    (c) =>
      ({
        '\\': '\\textbackslash{}',
        '&': '\\&',
        '%': '\\%',
        $: '\\$',
        '#': '\\#',
        _: '\\_',
        '{': '\\{',
        '}': '\\}',
        '~': '\\textasciitilde{}',
        '^': '\\textasciicircum{}',
      })[c]!,
  );
}

export function outline(nodes: readonly MarkdownNode[], depth = 0, detailBody = false): string {
  return nodes
    .flatMap((node) => {
      if (isCherryDetail(node) || isCherryPanelContainer(node)) return [outline(node.children, depth, true)];
      if (node.type === 'heading') {
        const title = markdownText(node);
        return [`${title}\n${'='.repeat(Math.max(1, Array.from(title).length))}`];
      }
      if (node.type === 'paragraph') return [markdownText(node)];
      if (node.type === 'code') return [`::\n\n  ${node.value.replace(/\n/g, '\n  ')}`];
      if (node.type === 'list')
        return node.children.flatMap((item) => [`${'  '.repeat(depth)}- ${markdownText(item)}`]);
      if (node.type === 'blockquote')
        return [
          markdownText(node)
            .split('\n')
            .map((line) => `  ${line}`)
            .join('\n'),
        ];
      if (detailBody && node.type === 'table')
        return node.children.map((row) => row.children.map(markdownText).join(' | '));
      return detailBody && node.type !== 'definition' && node.type !== 'footnoteDefinition' ? [markdownText(node)] : [];
    })
    .join('\n');
}

export function opml(nodes: readonly MarkdownNode[]): string {
  const rows = nodes
    .filter((node) => isCherryDetail(node) || isCherryPanelContainer(node) || node.type === 'heading' || node.type === 'list' || node.type === 'paragraph')
    .map((node) => {
      if (isCherryDetail(node) || isCherryPanelContainer(node)) return `<outline text="${escapeXml(markdownText(node).replace(/\n+/g, ' '))}"/>`;
      if (node.type === 'heading') return `<outline text="${escapeXml(markdownText(node))}"/>`;
      if (node.type === 'paragraph') return `<outline text="${escapeXml(markdownText(node))}"/>`;
      if (node.type !== 'list') return '';
      return `<outline>${node.children.map((item) => `<outline text="${escapeXml(markdownText(item))}"/>`).join('')}</outline>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>Markdown export</title></head><body>${rows}</body></opml>`;
}
