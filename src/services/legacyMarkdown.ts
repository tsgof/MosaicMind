import type { NoteDocument, RichTextNode } from '../domain/notes';

// Explicit, lossy copy only. Never used to save a legacy record or Markdown source.
export function legacyMarkdown(document: NoteDocument): string {
  const inline = (node: RichTextNode): string => {
    if (node.type === 'hardBreak') return '  \n';
    let value = node.text !== undefined ? node.text.replace(/([\\`*_[\]<>~&])/g, '\\$1') : (node.content ?? []).map(inline).join('');
    for (const mark of node.marks ?? []) {
      if (mark.type === 'code') { const raw = node.text ?? ''; const fence = '`'.repeat(Math.max(0, ...[...raw.matchAll(/`+/g)].map(m => m[0].length)) + 1); value = `${fence} ${raw} ${fence}`; }
      if (mark.type === 'bold') value = `**${value}**`;
      if (mark.type === 'italic') value = `*${value}*`;
      if (mark.type === 'strike') value = `~~${value}~~`;
    }
    return value;
  };
  const block = (node: RichTextNode): string => {
    const children = () => (node.content ?? []).map(block).join('\n\n');
    switch (node.type) {
      case 'paragraph': return inline(node).replace(/^( {0,3})(#{1,6}(?=\s)|[-+](?=\s)|(?:\d{1,9})[.)](?=\s)|={3,}$|-{3,}$)/gm, (_match, indent: string, marker: string) => indent + marker.replace(/([#\-+=.)])/g, '\\$1'));
      case 'heading': return `${'#'.repeat(Math.max(1, Math.min(6, Number(node.attrs?.level ?? 1))))} ${inline(node)}`;
      case 'horizontalRule': return '---';
      case 'codeBlock': { const raw = (node.content ?? []).map(n => n.text ?? '').join(''); const fence = '`'.repeat(Math.max(2, ...[...raw.matchAll(/`+/g)].map(m => m[0].length)) + 1); return `${fence}\n${raw}\n${fence}`; }
      case 'blockquote': return children().split('\n').map(line => `> ${line}`).join('\n');
      case 'bulletList': case 'orderedList': return (node.content ?? []).map((item, index) => { const prefix = node.type === 'bulletList' ? '- ' : `${Number(node.attrs?.start ?? 1) + index}. `; return block(item).split('\n').map((line, i) => (i ? ' '.repeat(prefix.length) : prefix) + line).join('\n'); }).join('\n');
      case 'listItem': return children();
      default: return inline(node);
    }
  };
  return document.content.map(block).join('\n\n') + '\n';
}
