import { mapChartText } from '../domain/markdownTableMap';
import { matrixChartText } from '../domain/markdownMatrixChart';
import { scatterText } from '../domain/markdownTableScatter';
import { listLayoutTables } from './markdownTableLayout';
import { projectTableLayouts } from './markdownTableProjection';
import { linkedChartMissingTable, isLinkedTableChartLanguage, resolveLinkedTableCharts } from '../domain/markdownLinkedTableChart';
import { mermaidLayoutMeta, parseMermaidLayout } from '../domain/mermaidLayout';
import { findMarkdownFrontMatter } from '../domain/markdownFrontMatter';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkDirective from 'remark-directive';
import { pinyinDirective } from '../domain/markdownPinyin';
import { remarkCherryInline } from './cherryInlineSyntax';
import { parseCherryPanels } from './cherryPanels';
import { parseCherryDetails } from './cherryDetails';
import { remarkCherryDirectives } from './cherryDirectives';
import remarkRehype, { type Options } from 'remark-rehype';
import rehypeSanitize from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import { defaultHandlers } from 'mdast-util-to-hast';
import { createLowlight } from 'lowlight';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import bash from 'highlight.js/lib/languages/bash';
import type { Root as MarkdownRoot, Html, LinkReference, Image, ImageReference, Code, Nodes, FootnoteReference } from 'mdast';
import type { State } from 'mdast-util-to-hast';
import type { Root, Element } from 'hast';
import { previewSchema } from './markdownPreviewSchema';
import { deriveMarkdown, type MarkdownDerived } from '../editor/markdownDerived';
import { resourceId } from '../domain/resourceReferences';
import { markExternalVideoParagraphs } from './markdownExternalVideo';
import { exportTargets, type ExportTargets } from './markdownExportSource';
import { previewSignatures } from './markdownPreviewCache';
import { imageDirective } from '../domain/markdownImagePresentation';
import { renderMarkdownToc } from './markdownToc';
import { applyMarkdownTableBreaks, tableBreakMarker } from './markdownTableBreaks';

export interface MarkdownAnalysis { ast: MarkdownRoot; tree: Root; derived?: MarkdownDerived; exportTargets?: ExportTargets; previewKeys?: string[]; timings?: Record<string, number> }
export interface MarkdownParseRequest { noteId: string; localVersion: number; source: string; purpose?: 'references' | 'flat-tables' }
export interface MarkdownParseResult { noteId: string; localVersion: number; analysis: MarkdownAnalysis }

interface FrontMatter { type: 'frontMatter'; value: string; position: NonNullable<MarkdownRoot['position']> }
declare module 'mdast' { interface RootContentMap { frontMatter: FrontMatter } }

// Opaque leading YAML/TOML blocks only; never interpret fields or modify authoritative source.
function frontMatter(source: string): FrontMatter | null {
  const range = findMarkdownFrontMatter(source);
  if (!range) return null;
  return { type: 'frontMatter', value: source.slice(range.from, range.to), position: {
    start: { line: 1, column: range.from + 1, offset: range.from },
    end: { line: range.line, column: range.closingColumn, offset: range.to },
  } };
}

const highlighter = createLowlight({ javascript, typescript, json, python, css, xml, bash });
const aliases: Record<string, string> = { js: 'javascript', ts: 'typescript', py: 'python', html: 'xml', sh: 'bash' };

// Cherry's source tab uses a JavaScript grammar fallback. Highlight on demand
// against the existing per-block budget without changing document export.
export function highlightMermaidSource(source: string) {
  return source.length <= 16_384 ? highlighter.highlight('javascript', source).children : [{ type: 'text' as const, value: source }];
}
const sanitizer = unified().use(rehypeSanitize, previewSchema);
export const sanitizePreviewTree = (tree: Root): Root => sanitizer.runSync(tree) as Root;

function remarkAlerts() {
  return (tree: MarkdownRoot) => {
    const visit = (node: Nodes) => {
      if (node.type === 'blockquote') {
        const paragraph = node.children[0];
        const first = paragraph?.type === 'paragraph' ? paragraph.children[0] : undefined;
        if (first?.type === 'text') {
          const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n|[ \t]+)?/i.exec(first.value);
          if (match) {
            const kind = match[1]!.toLowerCase();
            const labels: Record<string, string> = { note: '说明', tip: '提示', important: '重要', warning: '警告', caution: '注意' };
            first.value = first.value.slice(match[0].length);
            node.children.unshift({ type: 'paragraph', children: [{ type: 'strong', children: [{ type: 'text', value: labels[kind]! }] }] });
            node.data = { ...node.data, hName: 'aside', hProperties: { className: ['markdown-alert', `markdown-alert-${kind}`] } };
          }
        }
      }
      if ('children' in node) node.children.forEach(visit);
    };
    visit(tree);
  };
}

/** Derived data only: never serialize the AST back into authoritative Markdown. */
/** Code values contain the body only, without the closing fence newline. */
function isLongPreviewCode(text: string): boolean {
  const breaks = /\r\n?|\n/gu;
  for (let line = 0; line < 10; line++) if (!breaks.exec(text)) return false;
  return true;
}

export function analyzeMarkdown(source: string, purpose?: 'references' | 'flat-tables'): MarkdownAnalysis {
  const started = performance.now(); let highlightMs = 0, highlightedCharacters = 0;
  const rawBlock = (value: string): Element => ({ type: 'element', tagName: 'pre', properties: { className: ['md-frontmatter'] },
    children: [{ type: 'element', tagName: 'code', properties: {}, children: [{ type: 'text', value }] }] });
  const layoutComments = new Set<Html>();
  const options: Options = {
    allowDangerousHtml: false,
    handlers: {
      textDirective(state, node) {
        const pinyin = pinyinDirective(node);
        if (pinyin) {
          const result: Element = { type: 'element', tagName: 'ruby', properties: {}, children: [
            { type: 'text', value: pinyin.base, ...(node.children[0]?.position ? { position: node.children[0].position } : {}) },
            { type: 'element', tagName: 'rt', properties: {}, children: [{ type: 'text', value: pinyin.reading }] },
          ] };
          state.patch(node, result); return result;
        }
        const presentation = imageDirective(node);
        const fallback: Element = { type: 'element', tagName: 'code', properties: {}, children: [{ type: 'text', value: source.slice(node.position?.start.offset, node.position?.end.offset) }], ...(node.position ? { position: node.position } : {}) };
        if (!presentation) return fallback;
        const children = state.all(node), image = children[0];
        if (image?.type !== 'element' || typeof image.properties.dataResource !== 'string') return fallback;
        const result: Element = { ...image, properties: { ...image.properties, dataImageWidth: presentation.width ?? '', dataImageAlign: presentation.align,
          ...(presentation.decoration ? { dataImageDecoration: presentation.decoration } : {}) } };
        state.patch(node, result); return result;
      },
      containerDirective(state, node) {
        if (!node.data?.hName) return rawBlock(source.slice(node.position?.start.offset, node.position?.end.offset));
        const result: Element = { type: 'element', tagName: node.data.hName, properties: node.data.hProperties ?? {}, children: state.all(node) };
        state.patch(node, result); return result;
      },
      cherryInline(state, node) {
        const result: Element = { type: 'element', tagName: node.data.hName, properties: node.data.hProperties ?? {}, children: state.all(node) };
        state.patch(node, result); return result;
      },
      html(_state, node: Html) {
        if (layoutComments.has(node)) return undefined;
        return { type: 'element', tagName: 'code', properties: {}, children: [{ type: 'text', value: node.value }],
          ...(node.position ? { position: node.position } : {}) };
      },
      frontMatter(_state, node: FrontMatter) { return { ...rawBlock(node.value), position: node.position }; },
      linkReference(state, node: LinkReference) {
        if (node.identifier.startsWith('^')) return { type: 'text', value: source.slice(node.position?.start.offset, node.position?.end.offset) };
        return defaultHandlers.linkReference?.(state, node);
      },
      image(_state, node: Image) {
        return { type: 'element', tagName: 'span', properties: { className: ['md-image-placeholder'], dataResourceLabel: node.alt || '未命名图片' },
          children: [{ type: 'text', value: `图片未加载：${node.alt || '未命名图片'} — ${node.url}（远程请求与本地读取均未启用）` }],
          ...(resourceId(node.url) ? { properties: { className: ['md-image-placeholder'], dataResource: node.url, dataResourceLabel: node.alt || '未命名图片' } } : {}),
          ...(node.position ? { position: node.position } : {}) };
      },
      imageReference(state, node: ImageReference) {
        const definition = state.definitionById.get(node.identifier.toUpperCase());
        const address = definition?.url ?? source.slice(node.position?.start.offset, node.position?.end.offset);
        return { type: 'element', tagName: 'span', properties: { className: ['md-image-placeholder'], dataResourceLabel: node.alt || '未命名图片' },
          children: [{ type: 'text', value: `图片未加载：${node.alt || '未命名图片'} — ${address}（远程请求与本地读取均未启用）` }],
          ...(resourceId(address) ? { properties: { className: ['md-image-placeholder'], dataResource: address, dataResourceLabel: node.alt || '未命名图片' } } : {}),
          ...(node.position ? { position: node.position } : {}) };
      },
      inlineMath(_state, node) {
        return { type: 'element', tagName: 'span', ...(node.position ? { position: node.position } : {}), properties: { role: 'math', ariaLabel: node.value },
          children: [{ type: 'element', tagName: 'code', properties: { className: ['language-math', 'math-inline'] }, children: [{ type: 'text', value: node.value }] }] };
      },
      math(_state, node) {
        return { type: 'element', tagName: 'span', ...(node.position ? { position: node.position } : {}), properties: { role: 'math', ariaLabel: node.value },
          children: [{ type: 'element', tagName: 'pre', properties: {}, children: [{ type: 'element', tagName: 'code',
            properties: { className: ['language-math', 'math-display'] }, children: [{ type: 'text', value: node.value }] }] }] };
      },
      footnoteReference(state, node: FootnoteReference) {
        const rendered = defaultHandlers.footnoteReference(state, node);
        const anchor = rendered.children[0];
        const definition = state.footnoteById.get(node.identifier.toUpperCase());
        if (anchor?.type === 'element' && anchor.tagName === 'a' && definition) {
          anchor.properties.dataFootnoteLabel = definition.label ?? node.label ?? node.identifier;
        }
        return rendered;
      },
      code(_state, node: Code) {
        const start = performance.now();
        const language = node.lang ?? '';
        if (isLinkedTableChartLanguage(language)) {
          const chart = linkedCharts.get(node);
          if (!chart || 'error' in chart) return { type: 'element', tagName: 'p', properties: {},
            children: [{ type: 'text', value: `联动图表暂不可用：${chart?.error ?? linkedChartMissingTable}` }],
            ...(node.position ? { position: node.position } : {}) };
          if ('map' in chart) return { type: 'element', tagName: 'pre', properties: { dataMapChart: JSON.stringify(chart.map) },
            children: [{ type: 'text', value: mapChartText(chart.map) }], ...(node.position ? { position: node.position } : {}) };
          if ('matrix' in chart) return { type: 'element', tagName: 'pre', properties: { dataMatrixChart: JSON.stringify(chart.matrix) },
            children: [{ type: 'text', value: matrixChartText(chart.matrix) }], ...(node.position ? { position: node.position } : {}) };
          if ('scatter' in chart) return { type: 'element', tagName: 'pre', properties: { dataScatterChart: JSON.stringify(chart.scatter) },
            children: [{ type: 'text', value: scatterText(chart.scatter) }], ...(node.position ? { position: node.position } : {}) };
          return { type: 'element', tagName: 'pre', properties: { dataLinkedTableChart: true },
            children: [{ type: 'element', tagName: 'code', properties: { dataLanguage: 'mermaid' }, children: [{ type: 'text', value: chart.mermaid }] }],
            ...(node.position ? { position: node.position } : {}) };
        }
        const name = aliases[language.toLowerCase()] ?? language.toLowerCase();
        const highlight = node.value.length <= 16_384 && highlightedCharacters + node.value.length <= 65_536 && highlighter.registered(name);
        if (highlight) highlightedCharacters += node.value.length;
        const children = highlight ? highlighter.highlight(name, node.value).children.filter(child => child.type !== 'doctype') : [{ type: 'text' as const, value: node.value }];
        highlightMs += performance.now() - start;
        const offset = node.position?.start.offset;
        const fence = offset !== undefined && source.slice(offset, offset + 3);
        const fenced = fence === '```' || fence === '~~~';
        const foldable = fenced && isLongPreviewCode(node.value);
        const layout = name === 'mermaid' ? parseMermaidLayout(node.meta) : null;
        return { type: 'element', tagName: 'pre', properties: { ...(fenced ? { dataFencedCode: true } : {}), ...(foldable ? { dataFoldableCode: true } : {}),
          ...(layout ? { dataMermaidLayout: mermaidLayoutMeta(layout) } : {}) },
          children: [{ type: 'element', tagName: 'code', properties: { dataLanguage: language, className: ['hljs'] }, children }],
          ...(node.position ? { position: node.position } : {}) };
      },
    },
    unknownHandler(_state: State, node: Nodes) {
      const value = source.slice(node.position?.start.offset, node.position?.end.offset);
      if (node.type === 'textDirective') return { type: 'element', tagName: 'code', properties: {}, children: [{ type: 'text', value }], ...(node.position ? { position: node.position } : {}) };
      return rawBlock(value);
    },
  };
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkDirective).use(remarkCherryInline).use(remarkAlerts).use(remarkRehype, {
    ...options,
    clobberPrefix: 'markdown-preview-',
    footnoteLabel: '脚注',
    footnoteBackLabel: (referenceIndex: number) => `返回正文脚注 ${referenceIndex + 1}`,
  });
  const matter = frontMatter(source);
  const end = matter?.position.end.offset ?? 0;
  // Mask only derived parser input, preserving UTF-16 offsets and all line endings.
  const ast = parseCherryDetails(matter ? source.slice(0, end).replace(/[^\r\n]/g, ' ') + source.slice(end) : source, value => parseCherryPanels(value, masked => processor.parse(masked)));
  // micromark consumes ONE leading FEFF before assigning positions. It is still
  // authoritative source here (the codec already removed the encoding BOM).
  // Translate derived positions back instead of altering Markdown semantics.
  if (!matter && source.startsWith('\ufeff')) {
    const restore = (node: Nodes) => {
      if (node.position) for (const point of [node.position.start, node.position.end]) {
        if (point.offset !== undefined) point.offset++;
        if (point.line === 1) point.column++;
      }
      if ('children' in node) node.children.forEach(restore);
    };
    restore(ast);
  }
  if (matter) ast.children.unshift(matter);
  // Complete and reference-only consumers share the same derived block metadata.
  if (source.includes(tableBreakMarker)) applyMarkdownTableBreaks(ast);
  remarkCherryDirectives()(ast);
  const parsed = performance.now();
  // Export/backup/recovery require the COMPLETE AST and exact original-source
  // targets, but never display a preview. Skip only the unused HAST/highlighting.
  if (purpose === 'references') return { ast, tree: { type: 'root', children: [] }, exportTargets: exportTargets(ast, source), timings: { parseMs: parsed - started, totalMs: performance.now() - started } };
  const linkedCharts = resolveLinkedTableCharts(ast, source);
  const layouts = source.includes('<!-- mosaicmind:table-layout ') ? listLayoutTables(ast, source) : [];
  for (const layout of layouts) if (layout.marker) layoutComments.add(layout.marker);
  const tree = processor.runSync(ast) as unknown as Root;
  if (purpose !== 'flat-tables') projectTableLayouts(tree, layouts);
  const derived = deriveMarkdown(ast, source);
  renderMarkdownToc(tree, derived, source);
  markExternalVideoParagraphs(tree, source);
  const converted = performance.now(), preSanitized = sanitizePreviewTree(tree);
  const mathTree = unified().use(rehypeKatex, { trust: false, strict: 'warn', maxExpand: 1000, maxSize: 20, output: 'html' }).runSync(preSanitized) as Root;
  // Only generated KaTeX markup follows sanitization; trust:false rejects HTML/URL commands.
  const sanitized = mathTree, cleaned = performance.now();
  const targets = exportTargets(ast, source), derivedAt = performance.now();
  const previewKeys = previewSignatures(sanitized);
  return { ast, tree: sanitized, derived, exportTargets: targets, previewKeys, timings: { parseMs: parsed-started, transformMs: converted-parsed, highlightMs, sanitizeMs: cleaned-converted, deriveMs: derivedAt-cleaned, keyMs: performance.now()-derivedAt, totalMs: performance.now()-started } };
}
