import { z } from 'zod';
import type { JSONContent } from '@tiptap/core';
import type { NoteContent } from './noteContent';

type Attribute = string | number | boolean | null;
export interface RichTextNode {
  type: string;
  text?: string | undefined;
  attrs?: Record<string, Attribute> | undefined;
  content?: RichTextNode[] | undefined;
  marks?: { type: string; attrs?: Record<string, Attribute> | undefined }[] | undefined;
}

const attributes = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
const nodeSchema: z.ZodType<RichTextNode> = z.lazy(() => z.object({
  type: z.enum(['paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'hardBreak', 'horizontalRule']),
  text: z.string().optional(),
  attrs: attributes.optional(),
  content: z.array(nodeSchema).optional(),
  marks: z.array(z.object({
    type: z.enum(['bold', 'italic', 'strike', 'code', 'underline']),
    attrs: attributes.optional(),
  }).strict()).optional(),
}).strict());

export const documentSchema = z.object({
  type: z.literal('doc'),
  content: z.array(nodeSchema),
}).strict();
export type NoteDocument = z.infer<typeof documentSchema>;

export const emptyDocument = (): NoteDocument => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export function toEditorContent(document: NoteDocument): JSONContent {
  const node = (item: RichTextNode): JSONContent => ({
    type: item.type,
    ...(item.text !== undefined ? { text: item.text } : {}),
    ...(item.attrs !== undefined ? { attrs: item.attrs } : {}),
    ...(item.content !== undefined ? { content: item.content.map(node) } : {}),
    ...(item.marks !== undefined ? { marks: item.marks.map(mark => ({
      type: mark.type,
      ...(mark.attrs !== undefined ? { attrs: mark.attrs } : {}),
    })) } : {}),
  });
  return { type: 'doc', content: document.content.map(node) };
}

export interface NoteDraft {
  projectId?: string | null;
  title: string;
  content: NoteContent;
}

export interface NoteSummary {
  id: string;
  projectId?: string | null;
  title: string;
  excerpt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  revision: number;
  format?: 'markdown' | 'tiptap' | 'unknown';
  folderId?: string | null;
  folderName?: string | null;
  favorite?: boolean;
  issue?: string;
  /** Match evidence for a non-empty saved-document query; never derived from a draft. */
  searchMatch?: { kind: 'title' } | { kind: 'body'; preview?: string };
}

export interface Note extends NoteSummary, NoteDraft { plainText: string; }
export type NoteView = 'notes' | 'trash';

export class RepositoryError extends Error {
  constructor(public readonly kind: 'conflict' | 'invalid' | 'storage', message: string) {
    super(message);
    this.name = 'RepositoryError';
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof RepositoryError) return error.message;
  return '本地数据操作失败。请检查磁盘空间和文件权限后重试；当前编辑仍保留在窗口中。';
}

export const displayTitle = (title: string): string => title.trim() || '未命名文档';
