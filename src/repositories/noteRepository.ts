import type { Note, NoteDraft, NoteSummary, NoteView } from '../domain/notes';
import type { NoteCursor, NoteFolder, NoteListFilter, NoteOrganization, NotePage } from '../domain/organization';
import type { ImportTarget } from '../services/markdownImport';

export interface NoteRepository {
  list(query: string, view: NoteView, projectId?: string | null): Promise<NoteSummary[]>;
  listPage(filter: NoteListFilter, cursor?: NoteCursor | null, limit?: number): Promise<NotePage>;
  listFolders(projectId: string | null): Promise<NoteFolder[]>;
  createFolder(projectId: string | null, name: string, id?: string): Promise<void>;
  renameFolder(id: string, projectId: string | null, name: string): Promise<void>;
  deleteFolder(id: string, projectId: string | null): Promise<void>;
  getOrganization(id: string): Promise<NoteOrganization>;
  organize(id: string, patch: Partial<NoteOrganization>): Promise<void>;
  get(id: string): Promise<Note>;
  create(draft: NoteDraft, operationId?: string, importTarget?: ImportTarget): Promise<Note>;
  inspectImport(draft: NoteDraft, operationId: string, target: ImportTarget): Promise<Note | null>;
  save(id: string, draft: NoteDraft, expectedRevision: number, operationId?: string): Promise<Note>;
  setDeleted(id: string, deleted: boolean, expectedRevision: number, operationId?: string): Promise<Note>;
}
