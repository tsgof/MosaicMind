import type { Note, NoteDraft, NoteSummary, NoteView } from '../domain/notes';
import type { NoteCursor, NoteFolder, NoteListFilter, NoteOrganization, NotePage } from '../domain/organization';
import type { ImportTarget } from '../services/markdownImport';
import type { DraftRecord, SaveIntent } from '../domain/draftRecovery';
import type { HistoryRestore } from '../domain/noteHistory';
import type { DocumentCopy, DocumentOrigin } from '../domain/documentFiles';
import type { OperationRepository } from '../application/operationRepository';
import type { NavigationRepository } from './navigationRepository';

export type NoteReceiptIntent =
  | { kind: 'save'; request: SaveIntent }
  | { kind: 'create'; id: string; draft: NoteDraft }
  | { kind: 'copy'; request: DocumentCopy };

export interface NoteRepository {
  readonly navigation?: NavigationRepository;
  readonly operations?: OperationRepository;
  /** Read the original receipt before interpreting recovery arguments. */
  inspectNoteReceipt?(operationId: string, getIntent: () => NoteReceiptIntent | null): Promise<{ noteId: string; revision: number } | null>;
  documentOrigin(id: string): Promise<DocumentOrigin | null>;
  copyDocument(request: DocumentCopy, resources: string[]): Promise<Note>;
  stageCopy(request: DocumentCopy): Promise<void>;
  pendingCopy(): Promise<DocumentCopy | null>;
  resolveCopy(request: DocumentCopy): Promise<void>;
  recordRecent(id: string): Promise<void>;
  recent(projectId?: string | null): Promise<NoteSummary[]>;
  clearRecent(projectId?: string | null): Promise<void>;
  list(query: string, view: NoteView, projectId?: string | null): Promise<NoteSummary[]>;
  listPage(filter: NoteListFilter, cursor?: NoteCursor | null, limit?: number): Promise<NotePage>;
  listFolders(projectId: string | null): Promise<NoteFolder[]>;
  createFolder(projectId: string | null, name: string, id?: string): Promise<void>;
  renameFolder(id: string, projectId: string | null, name: string): Promise<void>;
  deleteFolder(id: string, projectId: string | null): Promise<void>;
  getOrganization(id: string): Promise<NoteOrganization>;
  organize(id: string, patch: Partial<NoteOrganization>): Promise<void>;
  get(id: string): Promise<Note>;
  find(id: string): Promise<Note | null>;
  inspectSave(request: SaveIntent): Promise<Note | null>;
  createRecoveryCopy(record: DraftRecord, resources: string[]): Promise<Note>;
  create(draft: NoteDraft, operationId?: string, importTarget?: ImportTarget): Promise<Note>;
  inspectImport(draft: NoteDraft, operationId: string, target: ImportTarget): Promise<Note | null>;
  save(id: string, draft: NoteDraft, expectedRevision: number, operationId?: string, historyRestore?: HistoryRestore): Promise<Note>;
  setDeleted(id: string, deleted: boolean, expectedRevision: number, operationId?: string): Promise<Note>;
}
