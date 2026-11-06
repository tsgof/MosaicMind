import type { Element, Root as HastRoot, RootContent, Text } from 'hast';
import type { RootContent as MarkdownNode } from 'mdast';
import type * as Docx from 'docx';
import type { Paragraph, Table } from 'docx';
import { analyzeMarkdown } from './markdownPipeline';

export const markdownExportFormats = [
  { id: 'html', label: 'HTML', extension: 'html' },
  { id: 'html-plain', label: 'HTML（无样式）', extension: 'html' },
  { id: 'rtf', label: 'RTF', extension: 'rtf' },
  { id: 'latex', label: 'LaTeX', extension: 'tex' },
  { id: 'mediawiki', label: 'MediaWiki', extension: 'mediawiki' },
  { id: 'rst', label: 'reStructuredText', extension: 'rst' },
  { id: 'textile', label: 'Textile', extension: 'textile' },
  { id: 'opml', label: 'OPML', extension: 'opml' },
  { id: 'docx', label: 'Word（DOCX）', extension: 'docx' },
  { id: 'pdf', label: 'PDF', extension: 'pdf' },
  { id: 'png', label: 'PNG（长图）', extension: 'png' },
  { id: 'epub', label: 'EPUB', extension: 'epub' },
] as const;
export type MarkdownExportFormat = (typeof markdownExportFormats)[number]['id'];
type Node = RootContent | Text;
const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const escapeXml = (s: string) => escapeHtml(s);
const tableCss = 'table{width:100%;table-layout:fixed;border-collapse:collapse}th,td{padding:.4rem .5rem;border:1px solid #9aa;overflow-wrap:anywhere;vertical-align:top}pre{white-space:pre-wrap;overflow-wrap:anywhere}';
const markdownText = (node: MarkdownNode): string =>
  'value' in node
    ? String(node.value)
    : 'children' in node
      ? node.children.map((child) => markdownText(child as MarkdownNode)).join('')
      : '';
function htmlNode(node: Node): string {
  if (node.type === 'text') return escapeHtml(node.value);
  if (node.type !== 'element') return '';
  const el = node as Element,
    body = el.children.map((child) => htmlNode(child as Node)).join('');
  const tag = el.tagName;
  if (!/^(p|h[1-6]|em|strong|del|blockquote|hr|ul|ol|li|input|table|thead|tbody|tr|th|td|pre|code|br|a)$/.test(tag))
    return body;
  if (tag === 'a') return `<a href="${escapeHtml(String(el.properties.href ?? ''))}">${body}</a>`;
  if (tag === 'input') return `<input type="checkbox" disabled${el.properties.checked === true ? ' checked' : ''}>`;
  if (tag === 'hr' || tag === 'br') return `<${tag}>`;
  return `<${tag}>${body}</${tag}>`;
}
function rtf(s: string) {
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
function latex(s: string) {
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
function outline(nodes: readonly MarkdownNode[], depth = 0): string {
  return nodes
    .flatMap((node) => {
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
      return [];
    })
    .join('\n');
}
function opml(nodes: readonly MarkdownNode[]): string {
  const rows = nodes
    .filter((node) => node.type === 'heading' || node.type === 'list' || node.type === 'paragraph')
    .map((node) => {
      if (node.type === 'heading') return `<outline text="${escapeXml(markdownText(node))}"/>`;
      if (node.type === 'paragraph') return `<outline text="${escapeXml(markdownText(node))}"/>`;
      if (node.type !== 'list') return '';
      return `<outline>${node.children.map((item) => `<outline text="${escapeXml(markdownText(item))}"/>`).join('')}</outline>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>Markdown export</title></head><body>${rows}</body></opml>`;
}
export type MarkdownExportArtifact = { format: string; data: Uint8Array };

type DocxApi = typeof Docx;
function docxRuns(node: MarkdownNode, api: DocxApi, style: { bold?: boolean; italics?: boolean; strike?: boolean } = {}): InstanceType<DocxApi['TextRun']>[] {
  if (node.type === 'text') return [new api.TextRun({ text: node.value, ...style })];
  if ('children' in node) {
    const next = { ...style, ...(node.type === 'strong' ? { bold: true } : {}), ...(node.type === 'emphasis' ? { italics: true } : {}), ...(node.type === 'delete' ? { strike: true } : {}) };
    return node.children.flatMap((child) => docxRuns(child as MarkdownNode, api, next));
  }
  return 'value' in node ? [new api.TextRun({ text: String(node.value), ...style })] : [];
}

function docxBlocks(nodes: readonly MarkdownNode[], api: DocxApi): (Paragraph | Table)[] {
  return nodes.flatMap((node): (Paragraph | Table)[] => {
    if (node.type === 'heading') {
      const heading = [api.HeadingLevel.HEADING_1, api.HeadingLevel.HEADING_2, api.HeadingLevel.HEADING_3, api.HeadingLevel.HEADING_4, api.HeadingLevel.HEADING_5, api.HeadingLevel.HEADING_6][node.depth - 1] ?? api.HeadingLevel.HEADING_1;
      return [new api.Paragraph({ heading, children: docxRuns(node, api) })];
    }
    if (node.type === 'paragraph') return [new api.Paragraph({ children: docxRuns(node, api) })];
    if (node.type === 'code') return [new api.Paragraph({ style: 'No Spacing', children: [new api.TextRun({ text: node.value, font: 'Consolas' })] })];
    if (node.type === 'blockquote') return node.children.flatMap((child) => {
      const item = child as MarkdownNode;
      return item.type === 'paragraph' ? [new api.Paragraph({ indent: { left: 720 }, children: docxRuns(item, api) })] : docxBlocks([item], api);
    });
    if (node.type === 'list') return node.children.flatMap((item, index) => [new api.Paragraph({ ...(node.ordered ? {} : { bullet: { level: 0 } }), children: [...(node.ordered ? [new api.TextRun(`${index + 1}. `)] : []), ...docxRuns(item as MarkdownNode, api)] })]);
    if (node.type === 'table') return [new api.Table({ width: { size: 100, type: api.WidthType.PERCENTAGE }, rows: node.children.map((row) => new api.TableRow({ children: row.children.map((cell) => new api.TableCell({ children: [new api.Paragraph({ children: docxRuns(cell as MarkdownNode, api) })] })) })) })];
    if (node.type === 'thematicBreak') return [new api.Paragraph({ children: [new api.TextRun('────────────────')] })];
    return [];
  });
}

async function renderDocument(source: string, title: string, format: 'pdf' | 'png'): Promise<MarkdownExportArtifact> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  if (typeof document === 'undefined') throw new Error('图像与 PDF 导出需要桌面文档环境。');
  const analysis = analyzeMarkdown(source);
  const host = document.createElement('article');
  host.lang = 'zh-CN';
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:794px;padding:48px;box-sizing:border-box;background:#fff;color:#202a2a;font:16px/1.65 "Microsoft YaHei","Segoe UI",sans-serif;overflow-wrap:anywhere';
  host.innerHTML = `<h1>${escapeHtml(title)}</h1>${analysis.tree.children.map((node) => htmlNode(node as Node)).join('')}`;
  const tableStyle = document.createElement('style');
  tableStyle.textContent = tableCss;
  host.prepend(tableStyle);
  document.body.append(host);
  try {
    const scale = format === 'png' ? 2 : 1.5;
    const pixels = host.scrollWidth * host.scrollHeight * scale * scale;
    if (host.scrollHeight * scale > 30_000 || pixels > 20_000_000) throw new Error('文档过长，图像导出最多 2000 万像素。');
    await document.fonts.ready;
    const canvas = await html2canvas(host, { scale, backgroundColor: '#ffffff', useCORS: false, logging: false });
    if (format === 'png') {
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('PNG 编码失败。')), 'image/png'));
      return { format, data: new Uint8Array(await blob.arrayBuffer()) };
    }
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
    const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
    const imageWidth = pageWidth;
    const pageCanvas = document.createElement('canvas'); pageCanvas.width = canvas.width; const sliceHeight = Math.ceil((pageHeight / imageWidth) * canvas.width); pageCanvas.height = sliceHeight;
    const context = pageCanvas.getContext('2d'); if (!context) throw new Error('PDF 页面渲染上下文不可用。');
    const headings = [...host.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')];
    for (let offset = 0; offset < canvas.height;) {
      let end = Math.min(offset + sliceHeight, canvas.height);
      if (end < canvas.height) {
        const cutY = end / scale;
        const orphan = headings.find((heading) => {
          const next = heading.nextElementSibling as HTMLElement | null;
          return next && heading.offsetTop < cutY && heading.offsetTop + heading.offsetHeight < cutY && next.offsetTop + next.offsetHeight > cutY;
        });
        if (orphan) end = Math.max(offset + Math.floor(sliceHeight * 0.6), Math.floor((orphan.offsetTop - 12) * scale));
      }
      const height = end - offset; pageCanvas.height = height;
      context.drawImage(canvas, 0, offset, canvas.width, height, 0, 0, canvas.width, height);
      if (offset) pdf.addPage();
      pdf.addImage(pageCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageWidth, (height * pageWidth) / canvas.width, undefined, 'FAST');
      offset = end;
    }
    return { format, data: new Uint8Array(pdf.output('arraybuffer')) };
  } finally { host.remove(); }
}

export async function convertMarkdownExport(source: string, title: string, format: MarkdownExportFormat): Promise<MarkdownExportArtifact> {
  const analysis = analyzeMarkdown(source),
    nodes = analysis.ast.children as MarkdownNode[];
  if (format === 'docx') {
    const api = await import('docx');
    const doc = new api.Document({ sections: [{ properties: {}, children: [new api.Paragraph({ text: title, heading: api.HeadingLevel.TITLE }), ...docxBlocks(nodes, api)] }] });
    const blob = await api.Packer.toBlob(doc);
    return { format, data: new Uint8Array(await blob.arrayBuffer()) };
  }
  if (format === 'epub') {
    const body = analysis.tree.children.map((node) => htmlNode(node as Node)).join('\n');
    const options = { title: title || 'MosaicMind 文档', lang: 'zh-CN', css: 'body{font-family:serif;line-height:1.6}table{border-collapse:collapse}td,th{border:1px solid;padding:.3em}' };
    const chapters = [{ title: title || '正文', content: `<h1>${escapeHtml(title)}</h1>${body}` }];
    if (typeof process !== 'undefined' && process.versions?.node) {
      const { default: epub } = await import('epub-gen-memory/bundle');
      const buffer = await epub(options, chapters);
      return { format, data: new Uint8Array(await buffer.arrayBuffer()) };
    }
    const { default: bundleUrl } = await import('epub-gen-memory/bundle?url');
    const epub = await new Promise<(options: object, chapters: { title: string; content: string }[]) => Promise<Blob>>((resolve, reject) => {
      const savedSharedArrayBuffer = Object.getOwnPropertyDescriptor(window, 'SharedArrayBuffer');
      const savedEpubGen = Object.getOwnPropertyDescriptor(window, 'epubGen');
      const restoreGlobals = () => {
        if (savedSharedArrayBuffer) Object.defineProperty(window, 'SharedArrayBuffer', savedSharedArrayBuffer);
        else Reflect.deleteProperty(window, 'SharedArrayBuffer');
        if (savedEpubGen) Object.defineProperty(window, 'epubGen', savedEpubGen);
        else Reflect.deleteProperty(window, 'epubGen');
      };
      const script = document.createElement('script');
      script.src = bundleUrl;
      script.onload = () => {
        const exported = (window as Window & { epubGen?: unknown }).epubGen;
        const candidate = typeof exported === 'function' ? exported : typeof exported === 'object' && exported !== null ? (exported as { default?: unknown }).default : undefined;
        restoreGlobals();
        if (typeof candidate === 'function') resolve(candidate as (options: object, chapters: { title: string; content: string }[]) => Promise<Blob>);
        else reject(new Error('EPUB 转换组件未能初始化。'));
      };
      script.onerror = () => { restoreGlobals(); reject(new Error('EPUB 转换组件加载失败。')); };
      document.head.append(script);
    });
    const blob = await epub(options, chapters);
    return { format, data: new Uint8Array(await blob.arrayBuffer()) };
  }
  if (format === 'pdf' || format === 'png') return renderDocument(source, title, format);
  let text: string;
  switch (format) {
    case 'html':
    case 'html-plain': {
      const body = analysis.tree.children.map((node) => htmlNode(node as Node)).join('\n');
      text = format === 'html-plain'
        ? `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escapeHtml(title)}</title><body>${body}</body></html>`
        : `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title><style>body{max-width:72ch;margin:3rem auto;padding:0 1rem;font:16px/1.7 system-ui,sans-serif;color:#202a2a}${tableCss}pre{overflow:auto;padding:1rem;background:#f2f5f4}img{max-width:100%}</style><body>${body}</body></html>`;
      break;
    }
    case 'rtf':
      text = rtf(nodes.map(markdownText).join('\n\n')); break;
    case 'latex':
      text = `\\documentclass{article}\n\\usepackage[UTF8]{ctex}\n\\begin{document}\n${nodes.map((node) => latex(markdownText(node))).join('\n\n')}\n\\end{document}\n`; break;
    case 'mediawiki':
      text = nodes
        .map((node) =>
          node.type === 'heading'
            ? `${'='.repeat(node.depth)}${markdownText(node)}${'='.repeat(node.depth)}`
            : markdownText(node),
        )
        .join('\n\n'); break;
    case 'rst':
      text = outline(nodes); break;
    case 'textile':
      text = nodes
        .map((node) => (node.type === 'heading' ? `h${node.depth}. ${markdownText(node)}` : markdownText(node)))
        .join('\n\n'); break;
    case 'opml':
      text = opml(nodes); break;
    default: throw new Error(`不支持的 Markdown 导出格式：${format}`);
  }
  return { format: format === 'latex' ? 'tex' : format, data: new TextEncoder().encode(text) };
}
export function renderMarkdownHtml(tree: HastRoot) {
  return tree.children.map((node) => htmlNode(node as Node)).join('\n');
}
