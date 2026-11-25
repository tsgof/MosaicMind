import { z } from 'zod';
import { RepositoryError, type Note, type NoteDraft } from '../domain/notes';
import type { HistoryRestore } from '../domain/noteHistory';
import type { DocumentCopy } from '../domain/documentFiles';
import type { NoteReceiptIntent } from './noteRepository';
import { prepareNote } from '../services/prepareNote';
import type { SqlClient } from './sqliteNoteRepository';

/**
 * Reconstructs the exact durable request before exposing a note-operation receipt.
 * Keeping this policy outside the repository avoids making the main CRUD class own
 * the application recovery protocol while preserving byte-for-byte verification.
 */
export async function inspectNoteReceipt(
  db: SqlClient,
  operationId: string,
  getIntent: () => NoteReceiptIntent | null,
  decode: (row: unknown) => Note,
): Promise<{ noteId: string; revision: number } | null> {
  const rows = await db.select<{ request_json: string; result_json: string | null }[]>(
    'SELECT request_json,result_json FROM note_operations WHERE operation_id=$1', [operationId],
  );
  const row = rows[0];
  if (!row?.result_json) return null;
  const intent = getIntent();
  if (!intent) return null;

  let expected: ReturnType<typeof saveRequest | typeof createRequest | typeof copyRequest>;
  if (intent.kind === 'save') {
    const { id, draft, revision } = intent.request;
    expected = saveRequest(id, draft, revision);
  } else if (intent.kind === 'create') {
    expected = createRequest(intent.draft, intent.id);
  } else {
    const raw: unknown = JSON.parse(row.request_json);
    const { resources } = z.object({ resources: z.array(z.uuid()).max(4096) }).parse(raw);
    expected = copyRequest(intent.request, resources);
  }

  if (row.request_json !== JSON.stringify(expected)) throw new RepositoryError('invalid', '原领域回执与固定任务不匹配');
  const note = decode(JSON.parse(row.result_json));
  return { noteId: note.id, revision: note.revision };
}

export function saveRequest(id: string, draft: NoteDraft, expectedRevision: number, historyRestore?: HistoryRestore) {
  const prepared = prepareNote(draft);
  return { kind: 'save', id, revision: expectedRevision, title: draft.title, content: prepared.contentJson,
    text: prepared.plainText, ...(historyRestore ? { historyRestore } : {}) };
}

export function createRequest(draft: NoteDraft, operationId: string) {
  const prepared = prepareNote(draft);
  return { kind: 'create', id: operationId, projectId: draft.projectId ?? null, title: draft.title,
    content: prepared.contentJson, text: prepared.plainText };
}

export function copyRequest(request: DocumentCopy, resources: string[]) {
  const prepared = prepareNote(request.draft);
  return { kind: 'workspace_copy', id: request.operationId, originId: request.originId,
    originCreatedAt: request.originCreatedAt, originRevision: request.originRevision, projectId: request.projectId,
    folderId: request.folderId, conversion: request.conversion, resources,
    title: request.draft.title, content: prepared.contentJson, text: prepared.plainText };
}
