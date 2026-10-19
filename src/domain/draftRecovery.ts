import { z } from 'zod';
import { noteContentSchema } from './noteContent';
import { historyRestoreSchema } from './noteHistory';

const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const draft = z.object({ projectId: z.string().uuid().nullable().optional(), title: z.string().max(200), content: noteContentSchema }).strict()
  .transform(v => ({ title: v.title, content: v.content, ...(v.projectId !== undefined ? { projectId: v.projectId } : {}) }));
export const saveIntentSchema = z.object({
  id: z.string().uuid(), draft, revision: version.positive(), version, operationId: z.string().uuid(),
  historyRestore: historyRestoreSchema.optional(),
}).strict();
export type SaveIntent = z.infer<typeof saveIntentSchema>;
export const draftRecordSchema = z.object({
  schemaVersion: z.literal(1), sessionId: z.string().uuid(), noteId: z.string().uuid(), generation: version.positive(),
  createdAt: z.string(), projectId: z.string().uuid().nullable(), baseRevision: version.positive(),
  localVersion: version, committedVersion: version, draft, pending: saveIntentSchema.nullable(),
  updatedAt: version, ignored: z.boolean(), supersedes: z.string().uuid().nullable(),
}).strict().superRefine((r, ctx) => {
  if (r.draft.content.format !== 'markdown' || (r.draft.projectId ?? null) !== r.projectId || r.committedVersion > r.localVersion ||
    (r.pending && (r.pending.id !== r.noteId || r.pending.version > r.localVersion || r.pending.version <= r.committedVersion ||
      r.pending.revision !== r.baseRevision || (r.pending.draft.projectId ?? null) !== r.projectId || r.pending.draft.content.format !== 'markdown'))) {
    ctx.addIssue({ code: 'custom', message: '草稿身份、版本或提交意图不一致' });
  }
});
export type DraftRecord = z.infer<typeof draftRecordSchema>;
export interface DraftPort {
  list(): Promise<{ records: unknown[]; diagnostics: string[] }>;
  write(record: DraftRecord): Promise<void>;
  discard(sessionId: string, generation: number): Promise<void>;
  afterBodyWrite?(): Promise<void>;
  acknowledge?(record: DraftRecord, intent: SaveIntent): Promise<void>;
}
