import { contentPlainText } from '../services/prepareNote';
import { RepositoryError, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { MemoryOrganization } from '../test/memoryOrganization';

export class MemoryRepository extends MemoryOrganization implements NoteRepository {
  readonly records = new Map<string, Note>();
  failSave = false;
  private counter = 0;
  async list(query: string, view: NoteView): Promise<NoteSummary[]> {
    return [...this.records.values()].filter(note => (view === 'trash' ? !!note.deletedAt : !note.deletedAt)
      && `${note.title}\n${note.plainText}`.includes(query));
  }
  async get(id: string): Promise<Note> {
    const note = this.records.get(id);
    if (!note) throw new Error('Missing note');
    return structuredClone(note);
  }
  async create(draft: NoteDraft): Promise<Note> {
    const id = `test-${++this.counter}`;
    const now = new Date().toISOString();
    const note: Note = { ...draft, plainText: contentPlainText(draft.content), id, excerpt: contentPlainText(draft.content).slice(0, 100), createdAt: now, updatedAt: now, deletedAt: null, revision: 1 };
    this.records.set(id, structuredClone(note));
    return this.get(id);
  }
  async save(id: string, draft: NoteDraft, expectedRevision: number): Promise<Note> {
    if (this.failSave) throw new RepositoryError('storage', '模拟磁盘失败');
    const previous = await this.get(id);
    if (previous.revision !== expectedRevision) throw new RepositoryError('conflict', '修订冲突');
    this.records.set(id, { ...previous, ...draft, plainText: contentPlainText(draft.content), excerpt: contentPlainText(draft.content).slice(0, 100), revision: expectedRevision + 1 });
    return this.get(id);
  }
  async setDeleted(id: string, deleted: boolean, expectedRevision: number): Promise<Note> {
    const note = await this.get(id);
    if (note.revision !== expectedRevision) throw new Error('Conflict');
    this.records.set(id, { ...note, deletedAt: deleted ? new Date().toISOString() : null, revision: expectedRevision + 1 });
    return this.get(id);
  }
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

