import { z } from 'zod';
import { documentSchema, RepositoryError, type NoteDocument } from './notes';

export const noteContentSchema = z.discriminatedUnion('format', [
  z.object({
    format: z.literal('markdown'), schemaVersion: z.literal(1), source: z.string(),
    textFormat: z.object({ encoding: z.literal('utf-8'), bom: z.boolean(), eol: z.enum(['lf', 'crlf']) }).strict(),
  }).strict(),
  z.object({ format: z.literal('tiptap'), schemaVersion: z.literal(1), document: documentSchema }).strict(),
]);
export type NoteContent = z.infer<typeof noteContentSchema>;
export type MarkdownContent = Extract<NoteContent, { format: 'markdown' }>;

export const markdownContent = (source = ''): MarkdownContent => ({
  format: 'markdown', schemaVersion: 1, source,
  textFormat: { encoding: 'utf-8', bom: false, eol: source.includes('\r\n') ? 'crlf' : 'lf' },
});
export const richTextContent = (document: NoteDocument): NoteContent => ({ format: 'tiptap', schemaVersion: 1, document });

// Used by current notes, version history and operation receipts. Never fall back to an empty doc.
export function decodeNoteContent(json: string): NoteContent {
  try {
    const value: unknown = JSON.parse(json);
    const legacy = documentSchema.safeParse(value);
    if (legacy.success) return richTextContent(legacy.data);
    return noteContentSchema.parse(value);
  } catch {
    throw new RepositoryError('storage', '笔记正文损坏或格式/版本不受支持，原始记录已保留，未覆盖正文。');
  }
}

export function encodeNoteContent(content: NoteContent): string {
  const result = noteContentSchema.safeParse(content);
  if (!result.success) throw new RepositoryError('invalid', '笔记正文格式或版本无效，未写入数据库。');
  const json = JSON.stringify(result.data);
  if (json.length > 4_000_000) throw new RepositoryError('invalid', '单篇笔记内容超过当前 4 MB 限制，请拆分后保存。');
  return json;
}
