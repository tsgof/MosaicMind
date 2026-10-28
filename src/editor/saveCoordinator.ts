import { RepositoryError, type Note } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import type { DocumentSession } from './documentSession';
import type { DraftRecovery } from '../services/draftRecovery';
import type { SaveIntent } from '../domain/draftRecovery';
import { prepareNote } from '../services/prepareNote';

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
  let pendingAuthority: (() => boolean) | undefined;
  let conflict = false;
  const cancel = () => clearTimeout(timer);
  const flush = (operationId?: string, fixed?: SaveIntent, canSubmit?: () => boolean): Promise<boolean> => {
    cancel();
    if (operationId && pending && pending.operationId !== operationId) return Promise.resolve(false);
    if (options.invalid() || conflict) return Promise.resolve(false);
    if (saving) return saving;
    const run = async () => {
      const session = options.session();
      if (!session) return true;
      if (fixed && (fixed.id !== session.noteId || fixed.revision !== session.baseRevision || fixed.version !== session.localVersion ||
        JSON.stringify(prepareNote(fixed.draft).draft) !== JSON.stringify(prepareNote(session.draft).draft))) return false;
      if (session.recoveryHold) return false;
      while (session.localVersion !== session.committedVersion) {
        if (options.invalid()) return false;
        options.status('saving');
        try {
          // Automatic flush/close must not silently inherit a revoked external permission.
          if (canSubmit) { pendingAuthority = canSubmit; canSubmit = undefined; }
          pending ??= freeze(fixed ?? { ...session.capture(), ...(operationId ? { operationId } : {}) });
          fixed = undefined;
          operationId = undefined;
          await options.recovery?.beforeSubmit(session, pending);
          if (pendingAuthority && !pendingAuthority()) throw new RepositoryError('storage', '外部授权已变化，固定意图及草稿保留，请重新授权后核实原任务。');
          const note = pending.historyRestore
            ? await repository.save(pending.id, pending.draft, pending.revision, pending.operationId, pending.historyRestore)
            : await repository.save(pending.id, pending.draft, pending.revision, pending.operationId);
          await options.recovery?.confirmed(session, pending, note);
          session.confirm(pending.version, note.revision);
          session.historyRestore = undefined;
          pending = null;
          pendingAuthority = undefined;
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
    reset() { cancel(); pending = null; pendingAuthority = undefined; conflict = false; },
    restore(request: NonNullable<typeof pending> | null) { cancel(); pending = request ? freeze(structuredClone(request)) : null; pendingAuthority = undefined; conflict = false; },
    isSaving: () => saving !== null,
    hasConflict: () => conflict,
  };
}
