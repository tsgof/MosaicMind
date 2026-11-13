import { z } from 'zod';
import { boardId, themeSchema } from './domain';

const version = z.number().int().nonnegative();
const snapshot = z.strictObject({
  documentId: boardId, sessionId: boardId, localVersion: version, expectedRevision: version,
  title: z.string().max(200), phase: z.enum(['saved', 'dirty', 'saving', 'unknown', 'conflict', 'recoveryHold']),
  deletedAt: z.string().nullable(), readonly: z.boolean(), composing: z.boolean(),
  elementCount: z.number().int().min(0).max(5000), undo: version, redo: version, pendingOperationId: boardId.nullable(),
});
const receipt = z.strictObject({
  operationId: boardId, requestHash: z.string().regex(/^[a-f0-9]{64}$/), documentId: boardId,
  sessionId: boardId, localVersion: version, revision: version, deletedAt: z.string().nullable(),
});
// Independent tool contract: all envelope data fields are discoverable, bounded
// and validated. Element records retain the pinned engine's JSON vocabulary.
export const boardResultData = z.strictObject({
  documentId: boardId.optional(), revision: version.optional(), snapshot: snapshot.nullable().optional(),
  receipt: receipt.nullable().optional(), message: z.string().max(2048).optional(),
  action: z.enum(['open', 'close', 'delete', 'import', 'export']).optional(),
  items: z.array(z.strictObject({ id: boardId, title: z.string().max(200), projectId: boardId.nullable(), revision: version, deletedAt: z.string().nullable(), updatedAt: z.string() })).max(40).optional(),
  more: z.boolean().optional(), title: z.string().max(200).optional(), deletedAt: z.string().nullable().optional(), theme: themeSchema.optional(),
  total: z.number().int().min(0).max(5000).optional(),
  elements: z.array(z.object({ id: z.string().min(1).max(128), childIds: z.array(z.string().max(128)).max(5000) }).catchall(z.json())).max(128).optional(),
  nextOffset: z.number().int().min(0).max(5000).nullable().optional(),
  published: z.boolean().optional(), path: z.string().max(32768).optional(),
  files: z.array(z.strictObject({ name: z.string().max(32768), sha256: z.string().regex(/^[a-f0-9]{64}$/), size: z.number().int().nonnegative() })).max(32).optional(),
});
