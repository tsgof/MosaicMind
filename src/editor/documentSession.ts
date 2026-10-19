import type { Note, NoteDraft } from '../domain/notes';
import { prepareNote } from '../services/prepareNote';
import type { SaveIntent } from '../domain/draftRecovery';
import type { HistoryRestore } from '../domain/noteHistory';

export class DocumentSession {
  readonly sessionId: string;
  recoveryHold = false;
  composing = false;
  readonly noteId: string;
  localVersion = 0;
  committedVersion = 0;
  baseRevision: number;
  draft: NoteDraft;
  historyRestore: HistoryRestore | undefined;

  constructor(note: Note, sessionId: string = crypto.randomUUID()) {
    this.sessionId = sessionId;
    this.noteId = note.id;
    this.baseRevision = note.revision;
    this.draft = prepareNote(note).draft;
  }
  apply(draft: NoteDraft) {
    this.draft = draft;
    this.localVersion++;
  }
  capture(): SaveIntent {
    return { id: this.noteId, draft: prepareNote(this.draft).draft, revision: this.baseRevision, version: this.localVersion, operationId: crypto.randomUUID(), ...(this.historyRestore ? { historyRestore: structuredClone(this.historyRestore) } : {}) };
  }
  confirm(version: number, revision: number) {
    this.committedVersion = version;
    this.baseRevision = revision;
  }
}
