import { RepositoryError, type Note } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import type { DocumentSession } from './documentSession';

type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

// The original workspace queue, isolated without changing SQLite's transaction/receipt boundary.
export function createSaveCoordinator(repository: NoteRepository, options: {
  session(): DocumentSession | null;
  invalid(): boolean;
  status(status: SaveStatus): void;
  committed(note: Note, status: SaveStatus): void;
  failed(error: unknown): void;
  refreshed(): void;
}, debounceMs = 600) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<boolean> | null = null;
  let pending: ReturnType<DocumentSession['capture']> | null = null;
  let conflict = false;
  const cancel = () => clearTimeout(timer);
  const flush = (): Promise<boolean> => {
    cancel();
    if (options.invalid() || conflict) return Promise.resolve(false);
    if (saving) return saving;
    const run = async () => {
      const session = options.session();
      if (!session) return true;
      while (session.localVersion !== session.committedVersion) {
        if (options.invalid()) return false;
        options.status('saving');
        try {
          pending ??= freeze(session.capture());
          const note = await repository.save(pending.id, pending.draft, pending.revision, pending.operationId);
          session.confirm(pending.version, note.revision);
          pending = null;
          options.committed(note, options.invalid() ? 'error' : session.localVersion === session.committedVersion ? 'saved' : 'dirty');
        } catch (error) {
          conflict = error instanceof RepositoryError && error.kind === 'conflict';
          options.status('error');
          options.failed(error);
          return false;
        }
      }
      return true;
    };
    // Defer one microtask so even a synchronous failure clears the shared in-flight promise.
    saving = Promise.resolve().then(run).finally(() => { saving = null; });
    return saving.then(ok => { if (ok) options.refreshed(); return ok; });
  };
  return {
    flush,
    schedule() { cancel(); if (!conflict && !options.invalid()) timer = setTimeout(() => { void flush(); }, debounceMs); },
    cancel,
    reset() { cancel(); pending = null; conflict = false; },
    isSaving: () => saving !== null,
    hasConflict: () => conflict,
  };
}
