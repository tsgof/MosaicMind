import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { normalizeWordPaste } from './wordPaste';

export const richPasteLimit = 1048576;
const allowed = new Set('p div span h1 h2 h3 h4 h5 h6 br hr strong b em i del s strike u sup sub mark a ul ol li blockquote pre code table thead tbody tfoot tr th td input'.split(' '));
const discard = 'script,style,link,meta,base,iframe,object,embed,svg,math,template,form,button,select,textarea,noscript,head';

/** A template is inert: no scripts, image loads or navigation. Turndown only
 * sees semantic tags, never raw clipboard attributes or live document nodes. */
export function convertRichPaste(html: string): { markdown: string; warnings: string[] } {
  if (!html || html.length > richPasteLimit) throw Error('富内容为空或超过 1 MiB，请缩小范围或使用 Ctrl+Shift+V 粘贴纯文本。');
  const template = document.createElement('template');
  const fragment = /<!--\s*StartFragment\s*-->([\s\S]*?)<!--\s*EndFragment\s*-->/i.exec(html);
  template.innerHTML = fragment?.[1] ?? html;
  const root = template.content, warnings = new Set<string>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ALL);
  const depths = new WeakMap<Node, number>(); let count = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const depth = (depths.get(node.parentNode!) ?? 0) + 1; depths.set(node, depth);
    if (++count > 20000 || depth > 64) throw Error('富内容结构过大或嵌套过深，请缩小粘贴范围。');
  }
  root.querySelectorAll(discard).forEach(node => node.remove());
  normalizeWordPaste(root);
  for (const node of [...root.querySelectorAll('*')].reverse()) {
    const tag = node.tagName.toLowerCase();
    if (tag === 'img' || tag === 'v:imagedata') {
      node.replaceWith(document.createTextNode('[图片：' + (node.getAttribute('alt') || '请通过插入资源添加') + ']'));
      warnings.add('图片未自动导入，请通过“插入资源”选择并确认。'); continue;
    }
    if (node.hasAttribute('hidden') || /(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)/i.test(node.getAttribute('style') ?? '')) { node.remove(); continue; }
    const style = (node as HTMLElement).style;
    const marks = [
      /^(bold|bolder|[6-9]00)$/i.test(style?.fontWeight ?? '') && !['b', 'strong'].includes(tag) ? 'strong' : '',
      style?.fontStyle === 'italic' && !['i', 'em'].includes(tag) ? 'em' : '',
      /line-through/.test(style?.textDecoration ?? '') && !['s', 'del', 'strike'].includes(tag) ? 'del' : '',
    ].filter(Boolean);
    for (const mark of marks) { const wrapper = document.createElement(mark); wrapper.append(...node.childNodes); node.append(wrapper); }
    if (!allowed.has(tag)) { node.replaceWith(...node.childNodes); continue; }
    const href = node.getAttribute('href')?.trim();
    const align = node.getAttribute('align') ?? style?.textAlign;
    const span = ['rowspan', 'colspan'].map(name => [name, node.getAttribute(name)] as const);
    const start = node.getAttribute('start'), checked = node.hasAttribute('checked'), type = node.getAttribute('type');
    [...node.attributes].forEach(attribute => node.removeAttribute(attribute.name));
    if (tag === 'a') {
      if (href && /^(https?:\/\/|#[\w-])/i.test(href) && !Array.from(href).some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) node.setAttribute('href', href);
      else if (href) warnings.add('不安全或相对链接已转为文字。');
    }
    if (tag === 'ol' && start && /^\d{1,6}$/.test(start)) node.setAttribute('start', start);
    if (tag === 'input') {
      if (type !== 'checkbox' || node.parentElement?.tagName !== 'LI') { node.remove(); continue; }
      node.setAttribute('type', 'checkbox'); if (checked) node.setAttribute('checked', '');
    }
    if (tag === 'th' || tag === 'td') {
      if (align && ['left', 'center', 'right'].includes(align)) node.setAttribute('align', align);
      for (const [name, value] of span) if (value && value !== '1') node.setAttribute(name, value);
    }
  }
  const service = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', br: '  \n' });
  service.use(gfm);
  // GFM plugin 1.0.2 uses single ~ and does not escape table pipes.
  service.addRule('strike', { filter: node => ['DEL', 'S', 'STRIKE'].includes(node.nodeName), replacement: content => '~~' + content + '~~' });
  service.addRule('literalText', { filter: ['u', 'sup', 'sub', 'mark'], replacement: content => content });
  service.addRule('tableCellSafe', { filter: ['td', 'th'], replacement: (content, node) =>
    (node.previousElementSibling ? ' ' : '| ') + content.trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|') + ' |' });
  service.addRule('safeLink', { filter: 'a', replacement: (content, node) => {
    const href = node.getAttribute('href');
    return href ? '[' + content + '](<' + href.replace(/</g, '%3C').replace(/>/g, '%3E') + '>)' : content;
  } });
  for (const table of [...root.querySelectorAll('table')].reverse()) {
    if (!table.rows.length) { table.remove(); continue; }
    if (table.querySelector('table,[rowspan],[colspan]') || table.rows.length > 100 || [...table.rows].some(row => row.cells.length > 32)) {
      warnings.add('合并、嵌套或超限表格已转为分段文字。');
      const fallback = document.createElement('div');
      for (const row of table.rows) { const p = document.createElement('p');
        for (const cell of row.cells) { if (p.childNodes.length) p.append(document.createTextNode(' | ')); p.append(...cell.childNodes); }
        fallback.append(p);
      }
      table.replaceWith(fallback); continue;
    }
    const first = table.rows[0]!;
    if ([...first.cells].some(cell => cell.tagName !== 'TH')) {
      warnings.add('无表头表格已将首行作为 Markdown 表头。');
      for (const cell of [...first.cells]) { const th = document.createElement('th'); th.append(...cell.childNodes); if (cell.hasAttribute('align')) th.setAttribute('align', cell.getAttribute('align')!); cell.replaceWith(th); }
    }
    const width = Math.max(...[...table.rows].map(row => row.cells.length));
    for (const row of table.rows) {
      while (row.cells.length < width) row.append(document.createElement(row === first ? 'th' : 'td'));
      for (const child of [...row.childNodes]) if (child.nodeType !== 1) child.remove();
    }
    for (const parent of [table, ...table.querySelectorAll('thead,tbody,tfoot')]) for (const child of [...parent.childNodes]) if (child.nodeType !== 1) child.remove();
  }
  const markdown = service.turndown(root);
  if (!markdown.trim()) throw Error('富内容中没有可粘贴的文字，请使用 Ctrl+Shift+V 粘贴纯文本，或通过插入资源添加图片。');
  if (markdown.length > 262144) throw Error('转换结果超过 256 KiB，请缩小粘贴范围。');
  return { markdown, warnings: [...warnings] };
}
