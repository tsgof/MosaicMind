import { emptyDocument, type NoteDocument } from '../domain/notes';

export function markdownToDocument(markdown: string): NoteDocument {
  const content: NoteDocument['content'] = [];
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];
  const flush = () => { if (paragraph.length) { content.push({ type: 'paragraph', content: [{ type: 'text', text: paragraph.join(' ') }] }); paragraph = []; } };
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) { flush(); content.push({ type: 'heading', attrs: { level: heading[1]!.length }, content: [{ type: 'text', text: heading[2]! }] }); continue; }
    if (/^\s*[-*+]\s+/.test(line)) { flush(); content.push({ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: line.replace(/^\s*[-*+]\s+/, '') }] }] }] }); continue; }
    if (/^\s*$/.test(line)) flush(); else paragraph.push(line);
  }
  flush();
  return content.length ? { type: 'doc', content } : emptyDocument();
}

export function documentToMarkdown(document: NoteDocument, title?: string): string {
  const lines: string[] = title?.trim() ? [`# ${title.trim()}`, ''] : [];
  const render = (node: NoteDocument['content'][number], depth = 0): void => {
    if (node.type === 'heading') lines.push(`${'#'.repeat(Number(node.attrs?.level ?? 1))} ${text(node)}`);
    else if (node.type === 'paragraph') lines.push(text(node));
    else if (node.type === 'bulletList') for (const item of node.content ?? []) lines.push(`${'  '.repeat(depth)}- ${text(item)}`);
    else if (node.type === 'orderedList') (node.content ?? []).forEach((item, index) => lines.push(`${index + 1}. ${text(item)}`));
    else if (node.type === 'codeBlock') lines.push('```', text(node), '```');
    else if (node.type === 'blockquote') lines.push(`> ${text(node)}`);
  };
  for (const node of document.content) render(node);
  return `${lines.join('\\n').replace(/\\n{3,}/g, '\\n\\n').trim()}\\n`;
}

function text(node: NoteDocument['content'][number]): string {
  return (node.content ?? []).map(child => child.text ?? text(child as NoteDocument['content'][number])).join('');
}
