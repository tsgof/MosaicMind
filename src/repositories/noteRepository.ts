import type { Note, NoteDraft, NoteSummary, NoteView } from '../domain/notes';

export interface NoteRepository {
  list(query: string, view: NoteView, projectId?: string | null): Promise<NoteSummary[]>;
  get(id: string): Promise<Note>;
  create(draft: NoteDraft, operationId?: string): Promise<Note>;
  save(id: string, draft: NoteDraft, expectedRevision: number, operationId?: string): Promise<Note>;
  setDeleted(id: string, deleted: boolean, expectedRevision: number, operationId?: string): Promise<Note>;
}
