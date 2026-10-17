import type { Note, NoteDraft } from '../domain/notes';
import { prepareNote } from '../services/prepareNote';

export class DocumentSession {
  readonly noteId: string;
  localVersion = 0;
  committedVersion = 0;
  baseRevision: number;
  draft: NoteDraft;

  constructor(note: Note) {
    this.noteId = note.id;
    this.baseRevision = note.revision;
    this.draft = prepareNote(note).draft;
  }
  apply(draft: NoteDraft) {
    this.draft = draft;
    this.localVersion++;
  }
  capture() {
    return { id: this.noteId, draft: prepareNote(this.draft).draft, revision: this.baseRevision, version: this.localVersion, operationId: crypto.randomUUID() };
  }
  confirm(version: number, revision: number) {
    this.committedVersion = version;
    this.baseRevision = revision;
  }
}
