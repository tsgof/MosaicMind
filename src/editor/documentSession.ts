import type { Note, NoteDraft } from '../domain/notes';
import { prepareNote } from '../services/prepareNote';
import type { SaveIntent } from '../domain/draftRecovery';
import type { HistoryRestore } from '../domain/noteHistory';
import { assertSaveReceipt, fixedSaveIntent, type DocumentIdentity } from '../domain/documentSnapshot';

export class DocumentSession {
  readonly sessionId: string;
  recoveryHold = false;
  composing = false;
  readonly noteId: string;
  readonly identity: DocumentIdentity;
  localVersion = 0;
  committedVersion = 0;
  baseRevision: number;
  draft: NoteDraft;
  historyRestore: HistoryRestore | undefined;

  constructor(note: Note, sessionId: string = crypto.randomUUID()) {
    this.sessionId = sessionId;
    this.noteId = note.id;
    this.identity = Object.freeze({ noteId: note.id, createdAt: note.createdAt, projectId: note.projectId ?? null });
    this.baseRevision = note.revision;
    this.draft = prepareNote(note).draft;
  }
  apply(draft: NoteDraft) {
    this.draft = draft;
    this.localVersion++;
  }
  capture(): SaveIntent {
    return fixedSaveIntent({ id: this.noteId, draft: this.draft, revision: this.baseRevision, version: this.localVersion, operationId: crypto.randomUUID(), ...(this.historyRestore ? { historyRestore: this.historyRestore } : {}) });
  }
  confirm(intent: SaveIntent, receipt: Note) {
    assertSaveReceipt(intent, receipt, this.identity);
    if (intent.revision !== this.baseRevision || intent.version > this.localVersion || intent.version <= this.committedVersion) {
      throw new Error('Save receipt does not belong to the pending session version');
    }
    this.committedVersion = intent.version;
    this.baseRevision = receipt.revision;
  }
}
