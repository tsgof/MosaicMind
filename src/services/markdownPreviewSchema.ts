import { cherryTabClasses, cherryColumnClasses, cherryColumnCountClass, cherryTimelineClass } from './cherryPanels';
import type { Options } from 'rehype-sanitize';

export const previewTags = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'em', 'strong', 'blockquote', 'hr',
  'ul', 'ol', 'li', 'input', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'del', 'a', 'pre', 'code', 'br', 'span', 'section', 'sup', 'sub', 'mark', 'u', 'aside', 'div', 'nav', 'details', 'summary', 'ruby', 'rt'];

// Applied before KaTeX. Raw HTML, SVG, styles and events are never accepted.
// IDs are restricted to generated footnotes; trusted KaTeX markup follows.
export const previewSchema: Options = {
  tagNames: previewTags,
  attributes: {
    '*': [['id', /^markdown-preview-heading-\d+$/]],
    p: ['dataExternalVideo', 'dataExternalVideoLabel', ['className', cherryTabClasses.title]],
    nav: ['ariaLabel', ['className', 'markdown-auto-toc']],
    a: ['href', 'title', 'dataFootnoteLabel', ['id', /^markdown-preview-fnref-/], 'ariaLabel', ['className', 'data-footnote-backref', 'data-footnote-ref']],
    code: ['dataLanguage', ['className', 'hljs', 'language-math', 'math-inline', 'math-display']],
    span: ['dataResource', 'dataResourceLabel', 'dataImageWidth', 'dataImageDecoration', ['dataImageAlign', 'inline', 'left', 'center', 'right', 'float-left', 'float-right'], 'dataCherryColor', 'dataCherryBackground', 'dataCherrySize', 'role', 'ariaLabel', ['className', /^hljs-[\w-]+$/, 'md-image-placeholder']],
    details: [['open', true]],
    div: [['dataCherryAlign', 'left', 'center', 'right', 'justify'], ['className', 'cherry-align', 'cherry-detail', 'cherry-detail__single', 'cherry-detail__multiple', 'cherry-detail-body', cherryTabClasses.group, cherryTabClasses.item, cherryColumnClasses.group, cherryColumnClasses.item, cherryColumnCountClass, cherryTimelineClass, 'sr-only']],
    pre: [['className', 'md-frontmatter'], ['dataFencedCode', true], ['dataFoldableCode', true], 'dataMermaidLayout', 'dataScatterChart', 'dataMatrixChart', 'dataMapChart', ['dataLinkedTableChart', true]],
    input: [['type', 'checkbox'], ['disabled', true], ['checked', true]],
    ul: [['className', 'contains-task-list']],
    ol: ['start', ['className', 'contains-task-list']],
    li: [['id', /^markdown-preview-fn-/], ['className', 'task-list-item']],
    section: ['id', ['className', 'footnotes']],
    sup: [['className', 'footnote-ref']],
    h2: [['id', 'footnote-label'], ['className', 'sr-only']],
    aside: [['className', /^markdown-alert(?:-[\w-]+)?$/]],
    table: [['dataMergedTable', true], ['dataInvalidTableLayout', true]],
    th: [['align', 'left', 'center', 'right'], 'rowSpan', 'colSpan', 'dataTableColumn'],
    td: [['align', 'left', 'center', 'right'], 'rowSpan', 'colSpan', 'dataTableColumn'],
  },
  protocols: { href: ['http', 'https', 'mosaicmind-resource'] },
  required: { input: { type: 'checkbox', disabled: true } },
  strip: ['script', 'style', 'iframe', 'svg', 'math', 'object', 'embed', 'form', 'img'],
  clobberPrefix: '',
};
