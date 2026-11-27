import { cherryStyle } from './cherryStyles';
import { containsCell, type LayoutTable } from './markdownTableLayout';
import { cherryTabClasses, isCherryPanelContainer } from './cherryPanels';
import { imageDirective, imageFloatSide } from '../domain/markdownImagePresentation';
import { pinyinDirective } from '../domain/markdownPinyin';
import { isCherryDetail } from './cherryDetails';
import type { RootContent as MarkdownNode } from 'mdast';
import type * as Docx from 'docx';
import type { Paragraph,Table } from 'docx';

export type DocxApi = typeof Docx;

export function docxRuns(node: MarkdownNode, api: DocxApi, style: Pick<Docx.IRunOptions, 'bold' | 'italics' | 'strike' | 'color' | 'shading'> = {}): InstanceType<DocxApi['TextRun']>[] {
  if (node.type === 'text') return [new api.TextRun({ text: node.value, ...style })];
  if (node.type === 'break') return [new api.TextRun({ break: 1, ...style })];
  if (node.type === 'textDirective') {
    const pinyin = pinyinDirective(node);
    if (pinyin) return [new api.TextRun({ text: `${pinyin.base}（${pinyin.reading}）`, ...style })];
    const presentation = imageDirective(node);
    const image = node.children[0];
    if (presentation && imageFloatSide(presentation.align) && (image?.type === 'image' || image?.type === 'imageReference'))
      return [new api.TextRun({ text: `[图片：${image.alt || '图片'}]`, ...style })];
  }
  if (node.type === 'cherryInline') {
    const color = cherryStyle(node.data.hProperties ?? {});
    // The DOCX writer takes RGB (without #), not CSS names or shorthand.
    const hex = (value: string | undefined) => /^#[\da-f]{6}$/i.test(value ?? '') ? value?.slice(1) : undefined;
    const foreground = hex(color.color), background = hex(color.backgroundColor);
    const next = { ...style, ...(foreground ? { color: foreground } : {}),
      ...(background ? { shading: { fill: background, type: api.ShadingType.CLEAR } } : {}) };
    return node.children.flatMap(child => docxRuns(child as MarkdownNode, api, next));
  }
  if ('children' in node) {
    const next = { ...style, ...(node.type === 'strong' ? { bold: true } : {}), ...(node.type === 'emphasis' ? { italics: true } : {}), ...(node.type === 'delete' ? { strike: true } : {}) };
    return node.children.flatMap((child) => docxRuns(child as MarkdownNode, api, next));
  }
  return 'value' in node ? [new api.TextRun({ text: String(node.value), ...style })] : [];
}

export function docxBlocks(nodes: readonly MarkdownNode[], api: DocxApi, layouts: readonly LayoutTable[] = []): (Paragraph | Table)[] {
  return nodes.flatMap((node): (Paragraph | Table)[] => {
    if (isCherryDetail(node) || isCherryPanelContainer(node)) return docxBlocks(node.children, api, layouts);
    if (node.type === 'paragraph' && (node.data?.hName === 'summary' || Array.isArray(node.data?.hProperties?.className) && node.data.hProperties.className.includes(cherryTabClasses.title)))
      return [new api.Paragraph({ children: docxRuns(node, api, { bold: true }) })];
    if (node.type === 'heading') {
      const heading = [api.HeadingLevel.HEADING_1, api.HeadingLevel.HEADING_2, api.HeadingLevel.HEADING_3, api.HeadingLevel.HEADING_4, api.HeadingLevel.HEADING_5, api.HeadingLevel.HEADING_6][node.depth - 1] ?? api.HeadingLevel.HEADING_1;
      return [new api.Paragraph({ heading, children: docxRuns(node, api) })];
    }
    if (node.type === 'footnoteDefinition' && node.children.some(child => child.type === 'table')) return [new api.Paragraph({ text: `脚注：${node.label ?? node.identifier}` }),
      ...docxBlocks(node.children, api, layouts)];
    if (node.type === 'paragraph') return [new api.Paragraph({ children: docxRuns(node, api) })];
    if (node.type === 'code') return [new api.Paragraph({ style: 'No Spacing', children: [new api.TextRun({ text: node.value, font: 'Consolas' })] })];
    if (node.type === 'blockquote') return node.children.flatMap((child) => {
      const item = child as MarkdownNode;
      return item.type === 'paragraph' ? [new api.Paragraph({ indent: { left: 720 }, children: docxRuns(item, api) })] : docxBlocks([item], api, layouts);
    });
    if (node.type === 'list') return node.children.flatMap((item, index) => [new api.Paragraph({ ...(node.ordered ? {} : { bullet: { level: 0 } }), children: [...(node.ordered ? [new api.TextRun(`${index + 1}. `)] : []), ...docxRuns(item as MarkdownNode, api)] })]);
    if (node.type === 'table') {
      const ranges = layouts.find(layout => layout.table === node)?.ranges ?? [];
      return [new api.Table({ width: { size: 100, type: api.WidthType.PERCENTAGE }, rows: node.children.map((row, r) => new api.TableRow({
        children: Array.from({ length: Math.max(node.align?.length ?? 0, row.children.length) }, (_, c) => {
          const range = ranges.find(range => containsCell(range, r, c));
          if (range && (range.top !== r || range.left !== c)) return [];
          const cell = row.children[c];
          return [new api.TableCell({ ...(range ? { rowSpan: range.bottom - r + 1, columnSpan: range.right - c + 1 } : {}),
            children: [new api.Paragraph({ children: cell ? docxRuns(cell as MarkdownNode, api) : [] })] })];
        }).flat(),
      })) })];
    }
    if (node.type === 'html' && layouts.some(layout => layout.marker === node)) return [];
    if (node.type === 'thematicBreak') return [new api.Paragraph({ children: [new api.TextRun('────────────────')] })];
    return [];
  });
}
