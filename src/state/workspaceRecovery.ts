import { defaultTabMode, replaceDocumentTab } from './workspaceDocumentTabs';
import { historyRestoreSnapshot } from '../domain/documentSnapshot';
import type { DraftRecord } from '../domain/draftRecovery';
import { errorMessage,type Note } from '../domain/notes';
import { DocumentSession } from '../editor/documentSession';
import { pendingDocumentEdit } from '../editor/pendingDocumentEdits';
import type { createSaveCoordinator } from '../editor/saveCoordinator';
import type { NoteRepository } from '../repositories/noteRepository';
import { recoveryResources,type DraftRecovery } from '../services/draftRecovery';
import type { StoreApi } from 'zustand/vanilla';
import type { WorkspaceDraftOptions,WorkspaceState } from './workspace';

export function workspaceRecovery({get,set,repository, coordinator, recovery, draftOptions}: { get(): WorkspaceState; set: StoreApi<WorkspaceState>['setState']; repository: NoteRepository; coordinator: ReturnType<typeof createSaveCoordinator>; recovery: DraftRecovery | null; draftOptions: WorkspaceDraftOptions | undefined; }): Pick<WorkspaceState,'restoreHistory'|'checkpointDraft'|'setComposition'|'restoreDraft'> {

return {
restoreHistory: async (detail, expected) => {
        const state = get(), prior = state.session, note = state.active;
        const pending = pendingDocumentEdit(prior);
        if (pending) { set({ error: pending }); return false; }
        if (!recovery || !prior || !note || state.busy || state.closing || state.editorInvalid || prior.composing ||
          state.saveStatus !== 'saved' || prior.recoveryHold || coordinator.isSaving() || coordinator.hasConflict() ||
          prior.localVersion !== prior.committedVersion || prior.sessionId !== expected.sessionId ||
          prior.baseRevision !== expected.revision || prior.localVersion !== expected.version ||
          detail.noteId !== note.id || !detail.content || detail.issue || detail.content.format !== 'markdown' || note.content.format !== 'markdown' || note.deletedAt) {
          set({ error: '当前草稿或保存状态已变化；请保留现有输入，先处理保存/冲突或恢复暂停，再重新确认历史恢复。' }); return false;
        }
        // No await before fixing the request. Repository validates external identity/revision in
        // the atomic save; never refresh expectedRevision and force a restore through a conflict.
        let snapshot: ReturnType<typeof historyRestoreSnapshot>;
        try { snapshot = historyRestoreSnapshot(note, detail); }
        catch (error) { set({ error: errorMessage(error) }); return false; }
        const session = new DocumentSession(note);
        session.apply(snapshot.draft);
        session.historyRestore = snapshot.restore;
        coordinator.reset(); coordinator.restore(session.capture()); recovery.track(session, note);
        set({ session, draft: session.draft, saveStatus: 'dirty', saveProblem: null, error: null,
          documentTabs: replaceDocumentTab(state, { note, session, mode: state.editorMode }) });
        return coordinator.flush();
      },
checkpointDraft: async () => recovery ? recovery.flush() : true,
setComposition: composing => {
        const session = get().session;
        if (!session) return;
        session.composing = composing;
        set({ session });
        if (composing) coordinator.cancel();
        else {
          recovery?.changed(session);
          if (session.localVersion !== session.committedVersion) coordinator.schedule();
          else if (get().saveStatus === 'dirty' && !get().editorInvalid && !coordinator.hasConflict() && !session.recoveryHold) set({ saveStatus: 'saved' });
        }
      },
restoreDraft: async (sessionId, copy) => {
        if (!recovery || get().busy || get().closing || get().session?.composing) return;
        const pending = pendingDocumentEdit(get().session);
        if (pending) { set({ error: pending }); return; }
        await recovery.store.getState().scan();
        const entry = recovery.store.getState().entries.find(e => e.record.sessionId === sessionId);
        if (!entry || entry.state === 'unknown' || (!copy && !['ready','retry'].includes(entry.state))) return;
        if (get().session?.localVersion !== get().session?.committedVersion && !(await get().save())) return;
        set({ busy: true });
        try {
          const record = entry.record;
          let note: Note;
          let next: DraftRecord;
          let session: DocumentSession;
          if (copy) {
            const ids = await (draftOptions?.resources ?? recoveryResources)(record);
            for (const id of ids) {
              if (!draftOptions?.verifyResource) throw new Error('Resource verification required');
              await draftOptions.verifyResource(record.noteId, id);
            }
            await repository.createRecoveryCopy(record, ids);
            const current = await repository.find(record.sessionId);
            if (!current || current.deletedAt || current.revision !== 1 || current.content.format !== 'markdown' || current.content.source !== '') throw new Error('Copy already changed');
            note = current;
            session = new DocumentSession(note);
            session.apply({ ...structuredClone(record.draft), title: note.title });
            next = { ...record, sessionId: session.sessionId, noteId: note.id, createdAt: note.createdAt, generation: 0,
              baseRevision: note.revision, draft: session.draft, localVersion: 1, committedVersion: 0, pending: null, ignored: false, supersedes: record.sessionId };
          } else {
            const current = await repository.find(record.noteId);
            if (!current || current.deletedAt || current.createdAt !== record.createdAt || (current.projectId ?? null) !== record.projectId || current.revision !== record.baseRevision) throw new Error('Document changed');
            note = current;
            session = new DocumentSession(note, record.sessionId);
            session.draft = structuredClone(record.draft);
            session.localVersion = record.localVersion;
            session.committedVersion = record.committedVersion;
            next = { ...record, ignored: false };
          }
          session.recoveryHold = true;
          const organization = await repository.getOrganization(note.id);
          const restored = await recovery.prepareRestore(next);
          coordinator.reset();
          recovery.track(session, note, restored);
          coordinator.restore(next.pending);
          set({ active: note, session, draft: session.draft, saveStatus: 'dirty', saveProblem: null, recoveryHold: true, editorInvalid: false, editorMode: defaultTabMode,
            documentTabs: replaceDocumentTab(get(), { note, session, mode: defaultTabMode }),
            view: 'notes', error: null, organizations: { ...get().organizations, [note.id]: organization } });
          await get().refresh();
        } catch { set({ error: '恢复尚未完成：文档、副本、资源或检查点无法核实；原记录已保留，请重新核对。已有副本不会重复创建。' }); }
        finally { set({ busy: false }); await recovery.store.getState().scan(); }
      }
};
}
