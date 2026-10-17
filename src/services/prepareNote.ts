import { encodeNoteContent, type NoteContent } from '../domain/noteContent';
import { RepositoryError, type NoteDraft, type RichTextNode } from '../domain/notes';

const block = new Set(['paragraph', 'heading', 'codeBlock', 'blockquote', 'bulletList', 'orderedList', 'listItem']);
function nodeText(node: RichTextNode): string {
  if (node.type === 'hardBreak') return '\n';
  if (node.text !== undefined) return node.text;
  return (node.content ?? []).map((child, index, children) =>
    nodeText(child) + (index < children.length - 1 && block.has(child.type) ? '\n' : ''),
  ).join('');
}

export function contentPlainText(content: NoteContent): string {
  // T0–T3 index fallback: raw Markdown is searchable without parsing or rewriting the source.
  return content.format === 'markdown' ? content.source : nodeText(content.document);
}

// Repository and coordinator prepare the same authoritative content; callers cannot supply an index.
export function prepareNote(draft: NoteDraft) {
  if (typeof draft.title !== 'string' || draft.title.length > 200) {
    throw new RepositoryError('invalid', '笔记标题无效或超过 200 个字符，未写入数据库。');
  }
  const contentJson = encodeNoteContent(draft.content);
  const content = JSON.parse(contentJson) as NoteContent;
  const snapshot: NoteDraft = {
    ...(draft.projectId !== undefined ? { projectId: draft.projectId } : {}), title: draft.title, content,
  };
  return { draft: snapshot, contentJson, plainText: contentPlainText(content) };
}
