import { mimeFromMarkdownMediaTitle } from '../domain/markdownMedia';
import { imageDecorationStyle, previewImagePresentation } from '../domain/markdownImagePresentation';
import { cherryTabClasses } from './cherryPanels';
import { mermaidLayoutMeta, parseMermaidLayout } from '../domain/mermaidLayout';
import type { Root, RootContent } from 'hast';
import { resourceId } from '../domain/resourceReferences';
import { cherryStyle } from './cherryStyles';
import { isMathRoot, mathClass, mathStyle, mathSvgAttributes, mathTags } from './markdownMath';
import { externalMarkdownUrl } from './markdownLinks';
import { escapeHtml } from './markdownTextExport';

// Fixed inline styles travel with the fragment across paste targets; never copy
// runtime stylesheets, external fonts, image bytes or a live preview DOM.
const clipboardStyles: Readonly<Record<string, string>> = {
  a: 'color:#285eaa;text-decoration:underline',
  blockquote: 'margin:12px 0;padding:4px 12px;border-left:3px solid #587eaa;color:#46515b',
  pre: 'white-space:pre-wrap;margin:12px 0;padding:8px;background:#f1f3f5;border:1px solid #d9dee3',
  code: 'font-family:Consolas,monospace;font-size:10pt',
  table: 'border-collapse:collapse;margin:8px 0',
  th: 'border:1px solid #aeb7be;padding:4px 8px;background:#eef1f3;font-weight:bold',
  td: 'border:1px solid #aeb7be;padding:4px 8px',
};

export function htmlNode(node: RootContent, inMath = false, images?: ReadonlyMap<string, string>, clipboard = false, staticDetails = false): string {
  if (node.type === 'text') return escapeHtml(node.value);
  if (node.type !== 'element') return '';
  const { tagName: tag, properties } = node;
  inMath ||= isMathRoot(properties);
  const body = node.children.map(child => htmlNode(child, inMath, images, clipboard, staticDetails)).join('');
  if (tag === 'p' && Array.isArray(properties.className) && properties.className.includes(cherryTabClasses.title)) return `<p><strong>${body}</strong></p>`;
  if (tag === 'details') return clipboard || staticDetails ? `<div>${body}</div>` : `<details${properties.open === true ? ' open' : ''}>${body}</details>`;
  if (tag === 'summary') return clipboard || staticDetails ? `<p><strong>${body}</strong></p>` : `<summary>${body}</summary>`;
  if (clipboard && tag === 'span' && Array.isArray(properties.className) && properties.className.includes('md-image-placeholder')) {
    const label = typeof properties.dataResourceLabel === 'string' ? properties.dataResourceLabel : '图片';
    return `<span>${escapeHtml(`[图片：${label}]`)}</span>`;
  }
  if (clipboard && properties.role === 'math') return `<code>${escapeHtml(String(properties.ariaLabel ?? '公式'))}</code>`;
  if (!/^(p|h[1-6]|em|strong|del|blockquote|hr|ul|ol|li|input|table|thead|tbody|tr|th|td|pre|code|br|a|span|section|sup|sub|mark|u|aside|div|nav|ruby|rt)$/.test(tag) && !(inMath && mathTags.has(tag))) return body;
  const attributes: Record<string, string> = {};
  const serializeStyle = (rules: Record<string, string>) => Object.entries(rules).map(([name, value]) => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ':' + value).join(';');
  const cherryStyles = serializeStyle(cherryStyle(properties));
  const clipboardStyle = clipboard ? clipboardStyles[tag] : undefined;
  const style = [clipboardStyle, cherryStyles].filter(Boolean).join(';');
  if (style) attributes.style = style;
  const id = typeof properties.dataResource === 'string' && resourceId(properties.dataResource);
  const image = !clipboard && tag === 'span' && id ? images?.get(id) : undefined;
  if (image) {
    const decorations = serializeStyle(imageDecorationStyle(previewImagePresentation(properties).decoration));
    return `<img src="${escapeHtml(image)}" alt="${escapeHtml(String(properties.dataResourceLabel ?? ''))}" style="${escapeHtml(decorations ? `${cherryStyles};${decorations}` : cherryStyles)}">`;
  }
  if (tag === 'a') {
    const href = String(properties.href ?? '');
    const media = resourceId(href) && mimeFromMarkdownMediaTitle(properties.title);
    if (media) return `<span>${body}（${media === 'video/mp4' ? '视频' : '音频'}附件）</span>`;
    if (clipboard) {
      const allowed = /^#markdown-preview-[^\s<>]+$/u.test(href) ? href : externalMarkdownUrl(href);
      if (!allowed) return `<span>${body}</span>`;
      attributes.href = allowed;
    } else attributes.href = href;
  }
  if (typeof properties.id === 'string') attributes.id = properties.id;
  if (typeof properties.ariaLabel === 'string') attributes['aria-label'] = properties.ariaLabel;
  if (properties.role === 'math') attributes.role = 'math';
  if (inMath) {
    for (const name of mathSvgAttributes) if (properties[name] !== undefined) attributes[name === 'strokeWidth' ? 'stroke-width' : name] = String(properties[name]);
    const styles = mathStyle(properties.style);
    if (styles) attributes.style = Object.entries(styles).map(([name, value]) => name + ':' + value).join(';');
  }
  const classes = mathClass(properties.className);
  if (classes) attributes.class = classes;
  if (['th', 'td'].includes(tag) && ['left', 'center', 'right'].includes(String(properties.align))) attributes.align = String(properties.align);
  if (tag === 'th' || tag === 'td') {
    for (const [prop, attr] of [['rowSpan', 'rowspan'], ['colSpan', 'colspan']] as const) {
      const value = properties[prop];
      if (typeof value === 'number' && Number.isInteger(value) && value > 1 && value <= 100) attributes[attr] = String(value);
    }
  }
  if (tag === 'ol' && typeof properties.start === 'number') attributes.start = String(properties.start);
  if (!clipboard && tag === 'pre' && node.children.some(child => child.type === 'element' && String(child.properties.dataLanguage).toLowerCase() === 'mermaid')) {
    attributes['data-mermaid-source'] = 'true';
    const layout = parseMermaidLayout(properties.dataMermaidLayout);
    if (layout) attributes['data-mermaid-layout'] = mermaidLayoutMeta(layout);
  }
  if (!clipboard && tag === 'pre' && typeof properties.dataMapChart === 'string') attributes['data-map-chart'] = properties.dataMapChart;
  if (!clipboard && tag === 'pre' && typeof properties.dataMatrixChart === 'string') attributes['data-matrix-chart'] = properties.dataMatrixChart;
  if (!clipboard && tag === 'pre' && typeof properties.dataScatterChart === 'string') attributes['data-scatter-chart'] = properties.dataScatterChart;
  const attrs = Object.entries(attributes).map(([name, value]) => ' ' + name + '="' + escapeHtml(value) + '"').join('');
  if (tag === 'input') return clipboard ? (properties.checked === true ? '[x] ' : '[ ] ') :
    '<input type="checkbox" disabled' + (properties.checked === true ? ' checked' : '') + '>';
  if (tag === 'hr' || tag === 'br') return '<' + tag + '>';
  return '<' + tag + attrs + '>' + body + '</' + tag + '>';
}
export function renderMarkdownClipboardHtml(tree: Root) {
  return `<div style="font-family:Arial,sans-serif;font-size:11pt;color:#202a2a">${tree.children.map(node => htmlNode(node, false, undefined, true)).join('\n')}</div>`;
}
