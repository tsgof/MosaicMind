import type { Options } from 'rehype-sanitize';

export const previewTags = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'em', 'strong', 'blockquote', 'hr',
  'ul', 'ol', 'li', 'input', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'del', 'a', 'pre', 'code', 'br', 'span'];

// No raw HTML, SVG, image sources, styles, IDs, event attributes, or document-generated properties.
// Applied AFTER highlighting. React independently selects its own tags and properties.
export const previewSchema: Options = {
  tagNames: previewTags,
  attributes: {
    a: ['href', 'title'],
    code: ['dataLanguage', ['className', 'hljs']],
    span: ['dataResource', 'dataResourceLabel', ['className', /^hljs-[\w-]+$/, 'md-image-placeholder']],
    pre: [['className', 'md-frontmatter']],
    input: [['type', 'checkbox'], ['disabled', true], ['checked', true]],
    ul: [['className', 'contains-task-list']],
    ol: ['start', ['className', 'contains-task-list']],
    li: [['className', 'task-list-item']],
    th: [['align', 'left', 'center', 'right']], td: [['align', 'left', 'center', 'right']],
  },
  protocols: { href: ['http', 'https', 'mosaicmind-resource'] },
  required: { input: { type: 'checkbox', disabled: true } },
  strip: ['script', 'style', 'iframe', 'svg', 'math', 'object', 'embed', 'form', 'img'],
  clobberPrefix: 'markdown-preview-',
};
