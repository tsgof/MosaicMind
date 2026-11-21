import type { NoteDraft } from './notes';
import { z } from 'zod';
import { noteContentSchema } from './noteContent';

/** Immutable user intent. Retries retain this ID, body and destination. */
export interface DocumentCopy {
  operationId: string;
  originId: string;
  originCreatedAt: string;
  originRevision: number;
  projectId: string | null;
  folderId: string | null;
  draft: NoteDraft;
  conversion: boolean;
}
export const documentCopySchema = z.object({
  operationId: z.string().uuid(), originId: z.string().uuid(), originCreatedAt: z.string(), originRevision: z.number().int().positive(),
  projectId: z.string().uuid().nullable(), folderId: z.string().uuid().nullable(), conversion: z.boolean(),
  draft: z.object({ projectId: z.string().uuid().nullable().optional(), title: z.string().max(200), content: noteContentSchema }).strict()
    .transform(value => ({ title: value.title, content: value.content, ...(value.projectId !== undefined ? { projectId: value.projectId } : {}) })),
}).strict();

export type DocumentOrigin = { originId: string; title: string; conversion: boolean } | { kind: 'windows_open' };
