import { RepositoryError, type Note } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import type { DocumentSession } from './documentSession';
import type { DraftRecovery } from '../services/draftRecovery';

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
  recovery?: DraftRecovery | undefined;
}, debounceMs = 600) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<boolean> | null = null;
  let pending: ReturnType<DocumentSession['capture']> | null = null;
  let conflict = false;
  const cancel = () => clearTimeout(timer);
  const flush = (operationId?: string): Promise<boolean> => {
    cancel();
    if (operationId && pending && pending.operationId !== operationId) return Promise.resolve(false);
    if (options.invalid() || conflict) return Promise.resolve(false);
    if (saving) return saving;
    const run = async () => {
      const session = options.session();
      if (!session) return true;
      if (session.recoveryHold) return false;
      while (session.localVersion !== session.committedVersion) {
        if (options.invalid()) return false;
        options.status('saving');
        try {
          pending ??= freeze({ ...session.capture(), ...(operationId ? { operationId } : {}) });
          operationId = undefined;
          await options.recovery?.beforeSubmit(session, pending);
          const note = pending.historyRestore
            ? await repository.save(pending.id, pending.draft, pending.revision, pending.operationId, pending.historyRestore)
            : await repository.save(pending.id, pending.draft, pending.revision, pending.operationId);
          await options.recovery?.confirmed(session, pending, note);
          session.confirm(pending.version, note.revision);
          session.historyRestore = undefined;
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
    schedule() { cancel(); if (!conflict && !options.invalid() && !options.session()?.recoveryHold) timer = setTimeout(() => { void flush(); }, debounceMs); },
    cancel,
    reset() { cancel(); pending = null; conflict = false; },
    restore(request: NonNullable<typeof pending> | null) { cancel(); pending = request ? freeze(structuredClone(request)) : null; conflict = false; },
    isSaving: () => saving !== null,
    hasConflict: () => conflict,
  };
}
