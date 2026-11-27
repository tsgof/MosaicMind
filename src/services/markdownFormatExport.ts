import { renderMapExportBlocks } from './markdownMapExport';
import { matrixChartLabels, readMatrixChartData } from '../domain/markdownMatrixChart';
import { scatterDataSchema } from '../domain/markdownTableScatter';
import { sanitizeMermaidSvg } from './mermaidRender';
import { listLayoutTables } from './markdownTableLayout';
import { materializeLinkedTableCharts } from '../domain/markdownLinkedTableChart';
import { mermaidLayoutStyle, parseMermaidLayout } from '../domain/mermaidLayout';
import type { Root as HastRoot } from 'hast';
import { htmlNode } from './markdownHtml';
import katexCss from 'katex/dist/katex.min.css?raw';
import type { RootContent as MarkdownNode } from 'mdast';
import { docxBlocks } from './markdownDocxExport';
import { analyzeMarkdown } from './markdownPipeline';
import { escapeHtml,latex,markdownText,opml,outline,rtf } from './markdownTextExport';
import { renderMermaidDataUrl,renderMermaidSvg } from './mermaidRender';

export const markdownExportFormats = [
  { id: 'md', label: 'Markdown（平铺表格）', extension: 'md' },
  { id: 'html', label: 'HTML', extension: 'html' },
  { id: 'html-plain', label: 'HTML（无样式）', extension: 'html' },
  { id: 'rtf', label: 'RTF', extension: 'rtf' },
  { id: 'latex', label: 'LaTeX', extension: 'tex' },
  { id: 'mediawiki', label: 'MediaWiki', extension: 'mediawiki' },
  { id: 'rst', label: 'reStructuredText', extension: 'rst' },
  { id: 'textile', label: 'Textile', extension: 'textile' },
  { id: 'opml', label: 'OPML', extension: 'opml' },
  { id: 'docx', label: 'Word（DOCX）', extension: 'docx' },
  { id: 'pdf', label: 'PDF（可检索）', extension: 'pdf' },
  { id: 'png', label: 'PNG（长图）', extension: 'png' },
  { id: 'epub', label: 'EPUB', extension: 'epub' },
] as const;
export type MarkdownExportFormat = (typeof markdownExportFormats)[number]['id'];
const tableCss = 'table{width:100%;table-layout:auto;border-collapse:collapse}th,td{padding:.35rem .4rem;border:1px solid #9aa;overflow-wrap:anywhere;vertical-align:top}th:first-child,td:first-child{min-width:3em}pre{white-space:pre-wrap;overflow-wrap:anywhere}';
const extensionCss = '.markdown-alert{margin:1em 0;padding:8px 12px;border-left:3px solid #376da6;background:#f2f6fa}.markdown-alert-tip{border-color:#26734d}.markdown-alert-important{border-color:#8056a5}.markdown-alert-warning,.markdown-alert-caution{border-color:#9b6400}.footnotes{border-top:1px solid #9aa;margin-top:2em;font-size:.9em}.katex-display{overflow-x:auto;overflow-y:hidden}.markdown-mermaid img{max-width:100%;height:auto}.markdown-mermaid{margin:1em 0;text-align:center}.markdown-render-error{color:#a12626}';
const documentExportCss = 'article>*:first-child{margin-top:0}h1,h2,h3,h4,h5,h6{line-height:1.3;margin:1.25em 0 .5em;break-after:avoid}h1{font-size:1.8em}h2{font-size:1.5em}h3{font-size:1.25em}p{margin:.7em 0}blockquote{margin:1em 0;padding:.1em 0 .1em 12px;border-left:3px solid #587eaa;color:#46515b}ul,ol{padding-left:1.6em}li{margin:.18em 0}hr{border:0;border-top:1px solid #aeb7be;margin:1.5em 0}a{color:#285eaa;text-decoration:underline}code{font-family:Consolas,"Microsoft YaHei",monospace;font-size:.9em;background:#f0f2f4;padding:1px 3px;border-radius:2px}pre{margin:1em 0;padding:9px 10px;background:#f1f3f5;border:1px solid #d9dee3;border-radius:3px;white-space:pre-wrap;overflow-wrap:anywhere}pre code{padding:0;background:transparent;border-radius:0;font-size:.92em}.preview-language{padding:3px 10px;background:#e9edf1;color:#53606b;font-size:.8em;border-bottom:1px solid #d9dee3}.preview-code{margin:1em 0;border:1px solid #d9dee3;border-radius:3px;background:#f1f3f5;overflow:hidden}.preview-code pre{margin:0;border:0;border-radius:0}.task-list-item{list-style:none}input[type=checkbox]{margin-right:.45em}th{background:#eef1f3;font-weight:600}.markdown-alert> :first-child{margin-top:0}.markdown-alert> :last-child{margin-bottom:0}.markdown-alert-note{border-color:#376da6;background:#f1f5fa}.markdown-alert-tip{border-color:#26734d;background:#f0f7f2}.markdown-alert-important{border-color:#8056a5;background:#f6f2f9}.markdown-alert-warning,.markdown-alert-caution{border-color:#9b6400;background:#fbf6eb}.hljs-keyword,.hljs-literal{color:#8056a5}.hljs-string,.hljs-attr{color:#176b45}.hljs-number,.hljs-title{color:#9b6400}.hljs-comment{color:#64717d}.md-image-placeholder{display:inline-block;padding:5px 7px;border:1px dashed #aeb7be;color:#64717d;font-size:.85em}.footnotes{padding-top:.7em}';
const mathFonts = import.meta.glob('/node_modules/katex/dist/fonts/*.woff2', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;
function mathExportCss(body: string): string {
  if (!body.includes('class="katex')) return '';
  return katexCss.replace(/@font-face[{][^}]+[}]/g, rule => {
    const name = /fonts[/](KaTeX_[^()]+[.]woff2)/.exec(rule)?.[1];
    const data = name ? mathFonts['/node_modules/katex/dist/fonts/' + name] : undefined;
    return data ? rule.replace(/src:[^;}]*/, 'src:url(' + data + ') format("woff2")') : '';
  });
}
async function renderMermaidBlocks(host: HTMLElement, inlineSvg = false, signal?: AbortSignal, keepLayout = true, noteId?: string): Promise<void> {
  for (const [index, block] of [...host.querySelectorAll<HTMLElement>('pre[data-scatter-chart],pre[data-matrix-chart]')].entries()) {
    signal?.throwIfAborted();
    try {
      if (index >= 20) throw new Error('超过图表导出数量限制');
      const matrix = block.dataset.matrixChart === undefined ? undefined : readMatrixChartData(block.dataset.matrixChart);
      const graphic = matrix ? { svg: (await import('./markdownMatrixChartRender')).matrixChartSvg(matrix), alt: matrixChartLabels[matrix.kind] }
        : await (async () => {
          const data = scatterDataSchema.parse(JSON.parse(block.dataset.scatterChart ?? ''));
          return { svg: (await import('./markdownScatterRender')).scatterSvg(data), alt: `散点图：${data.x} / ${data.y}` };
        })();
      const svg = sanitizeMermaidSvg(graphic.svg);
      const img = document.createElement('img');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      img.alt = graphic.alt;
      img.style.maxWidth = '100%';
      await img.decode();
      block.replaceWith(img);
    } catch { block.removeAttribute('data-scatter-chart'); block.removeAttribute('data-matrix-chart'); }
  }
  await renderMapExportBlocks(host, noteId, signal);
  const blocks = [...host.querySelectorAll<HTMLElement>('pre[data-mermaid-source]')];
  for (const [index, block] of blocks.entries()) {
    signal?.throwIfAborted();
    try {
      if (index >= 20) throw new Error('单次导出最多渲染 20 个 Mermaid 图表');
      const source = block.textContent ?? '';
      const svg = inlineSvg ? await renderMermaidSvg(source) : null;
      const url = inlineSvg ? null : await renderMermaidDataUrl(source);
      const figure = document.createElement('figure'); figure.className = 'markdown-mermaid';
      if (url) {
        const img = document.createElement('img'); img.src = url; img.alt = 'Mermaid 图表';
        await img.decode(); figure.append(img);
      } else {
        const vector = new DOMParser().parseFromString(svg!, 'image/svg+xml').documentElement;
        figure.append(document.importNode(vector, true));
      }
      const layout = keepLayout ? parseMermaidLayout(block.dataset.mermaidLayout) : null;
      if (layout && figure.firstElementChild instanceof Element) {
        const graphic = figure.firstElementChild as HTMLElement | SVGElement;
        const style = mermaidLayoutStyle(layout);
        const intrinsic = inlineSvg && layout.height === undefined && layout.width === 'auto' ? /^\d+(?:\.\d+)?px$/u.exec(graphic.style.maxWidth)?.[0] : undefined;
        Object.assign(graphic.style, style, intrinsic ? { maxWidth: `min(100%, ${intrinsic})` } : {});
        if (inlineSvg && layout.height !== undefined) {
          if (layout.width === 'auto') graphic.style.width = 'auto';
          const anchor = { left: 'xMin', center: 'xMid', right: 'xMax' }[layout.align];
          graphic.setAttribute('preserveAspectRatio', `${anchor}YMid meet`);
        }
      }
      block.replaceWith(figure);
    } catch (error) {
      const status = document.createElement('p'); status.className = 'markdown-render-error';
      status.textContent = '图表渲染失败，源码已保留：' + (error instanceof Error ? error.message : String(error));
      block.after(status);
    }
    block.removeAttribute('data-mermaid-source');
    block.removeAttribute('data-mermaid-layout');
  }
}
async function staticHtml(body: string, keepLayout = true, noteId?: string): Promise<string> {
  if (!body.includes('data-mermaid-source') && !body.includes('data-scatter-chart') && !body.includes('data-matrix-chart') && !body.includes('data-map-chart')) return body;
  if (typeof document === 'undefined') throw new Error('图表导出需要桌面文档环境。');
  const host = document.createElement('article'); host.innerHTML = body;
  await renderMermaidBlocks(host, false, undefined, keepLayout, noteId);
  return host.innerHTML;
}
export type MarkdownExportArtifact = { format: string; data: Uint8Array };

function exportBody(tree: HastRoot, title: string, hasHeading: boolean, images?: ReadonlyMap<string, string>) {
  return `${!hasHeading && title ? `<h1>${escapeHtml(title)}</h1>` : ''}${tree.children.map(node => htmlNode(node, false, images, false, true)).join('')}`;
}

export async function markdownPrintHtml(tree: HastRoot, title: string, hasHeading: boolean, images: ReadonlyMap<string, string>, signal?: AbortSignal, noteId?: string) {
  const host = document.createElement('article');
  host.innerHTML = exportBody(tree, title, hasHeading, images);
  await renderMermaidBlocks(host, true, signal, true, noteId);
  signal?.throwIfAborted();
  const css = documentExportCss + tableCss + extensionCss + mathExportCss(host.innerHTML) + `
    @page{size:A4;margin:15mm}
    :root{color-scheme:light;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    body{margin:0;color:#202a2a;font:11pt/1.65 "Microsoft YaHei","Segoe UI",sans-serif;overflow-wrap:anywhere}
    p,li{orphans:2;widows:2}h1,h2,h3,h4,h5,h6{break-after:avoid-page}
    img,figure,tr{break-inside:avoid;max-width:100%}img{height:auto;max-height:240mm;object-fit:contain}
    figure svg{display:block;max-width:100%;max-height:230mm;margin:auto}
    .preview-code,.katex-display{overflow:visible}thead{display:table-header-group}`;
  return `<title>${escapeHtml(title)}</title><style>${css}</style></head><body>${host.outerHTML}</body></html>`;
}

async function renderPng(source: string, title: string, keepTableLayout: boolean, noteId?: string): Promise<MarkdownExportArtifact> {
  const { default: html2canvas } = await import('html2canvas');
  if (typeof document === 'undefined') throw new Error('图像导出需要桌面文档环境。');
  const analysis = analyzeMarkdown(source, keepTableLayout ? undefined : 'flat-tables');
  const host = document.createElement('article');
  host.lang = 'zh-CN';
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:320px;padding:10px;box-sizing:border-box;background:#fff;color:#202a2a;font:12px/1.6 "Microsoft YaHei","Segoe UI",sans-serif;overflow-wrap:anywhere';
  host.innerHTML = exportBody(analysis.tree, title, analysis.ast.children.some(node => node.type === 'heading' && node.depth === 1));
  const style = document.createElement('style');
  style.textContent = documentExportCss + tableCss + extensionCss + mathExportCss(host.innerHTML);
  host.prepend(style);
  document.body.append(host);
  try {
    await renderMermaidBlocks(host, true, undefined, true, noteId);
    const scale = 2;
    if (host.scrollHeight * scale > 30_000 || host.scrollWidth * host.scrollHeight * scale * scale > 20_000_000)
      throw new Error('文档过长，图像导出最多 2000 万像素。');
    await document.fonts.ready;
    const canvas = await html2canvas(host, { scale, backgroundColor: '#ffffff', useCORS: false, logging: false });
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG 编码失败。')), 'image/png'));
    return { format: 'png', data: new Uint8Array(await blob.arrayBuffer()) };
  } finally { host.remove(); }
}

export async function convertMarkdownExport(source: string, title: string, format: Exclude<MarkdownExportFormat, 'pdf'>, keepTableLayout = false, noteId?: string): Promise<MarkdownExportArtifact> {
  const analysis = analyzeMarkdown(source, keepTableLayout ? undefined : 'flat-tables'),
    nodes = materializeLinkedTableCharts(analysis.ast, source) as MarkdownNode[];
  if (format === 'md') {
    const flat = listLayoutTables(analysis.ast, source).filter(layout => layout.marker).reduceRight((text, layout) =>
      text.slice(0, layout.table.position!.end.offset!) + text.slice(layout.marker!.position!.end.offset!), source);
    return { format, data: new TextEncoder().encode(flat) };
  }
  if (format === 'docx') {
    const api = await import('docx');
    const doc = new api.Document({ sections: [{ properties: {}, children: [new api.Paragraph({ text: title, heading: api.HeadingLevel.TITLE }), ...docxBlocks(nodes, api, keepTableLayout ? listLayoutTables(analysis.ast, source) : [])] }] });
    const blob = await api.Packer.toBlob(doc);
    return { format, data: new Uint8Array(await blob.arrayBuffer()) };
  }
  if (format === 'epub') {
    const body = await staticHtml(analysis.tree.children.map((node) => htmlNode(node, false, undefined, false, true)).join('\n'), true, noteId);
    const options = { title: title || 'MosaicMind 文档', lang: 'zh-CN', css: 'body{font-family:serif;line-height:1.6}' + tableCss + extensionCss + mathExportCss(body) };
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
  if (format === 'png') return renderPng(source, title, keepTableLayout, noteId);
  let text: string;
  switch (format) {
    case 'html':
    case 'html-plain': {
      const body = await staticHtml(analysis.tree.children.map((node) => htmlNode(node)).join('\n'), format !== 'html-plain', noteId);
      const mathCss = mathExportCss(body);
      text = format === 'html-plain'
        ? `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escapeHtml(title)}</title>${mathCss ? '<style>' + mathCss + '</style>' : ''}<body>${body}</body></html>`
        : `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title><style>body{max-width:72ch;margin:3rem auto;padding:0 1rem;font:16px/1.7 system-ui,sans-serif;color:#202a2a}${tableCss}${extensionCss}${mathCss}pre{overflow:auto;padding:1rem;background:#f2f5f4}img{max-width:100%}</style><body>${body}</body></html>`;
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
  return tree.children.map((node) => htmlNode(node)).join('\n');
}
