import type { NoteRepository } from '../repositories/noteRepository';
import { markdownContent } from '../domain/noteContent';
import { recoveryResources } from '../services/draftRecovery';
import { legacyMarkdown } from '../services/legacyMarkdown';
import type { StoreApi } from 'zustand/vanilla';
import type { WorkspaceState } from './workspace';

export function workspaceCopies({get,set,repository}: { get(): WorkspaceState; set: StoreApi<WorkspaceState>['setState']; repository: NoteRepository;  }): Pick<WorkspaceState,'captureCopy'|'copyDocument'|'flushCopies'|'loadCopyIntent'> {
let copying: Promise<boolean> | null = null;
return {
captureCopy: (conversion = false) => {
        const { active, draft, session, editorInvalid, closing, busy } = get();
        if (!active || !draft || !session || session.composing || editorInvalid || active.deletedAt || closing || busy) return null;
        if (conversion && draft.content.format !== 'tiptap') return null;
        return { operationId: crypto.randomUUID(), originId: active.id, originCreatedAt: active.createdAt,
          originRevision: session.baseRevision, projectId: active.projectId ?? null,
          folderId: get().organizations[active.id]?.folderId ?? null,
          draft: { ...structuredClone(draft), title: `${draft.title.slice(0, 180).replace(/[\uD800-\uDBFF]$/, '')}${conversion ? '（Markdown 副本）' : '（副本）'}`,
            ...(conversion && draft.content.format === 'tiptap' ? { content: markdownContent(legacyMarkdown(draft.content.document)) } : {}) }, conversion };
      },
copyDocument: (request, canSubmit = () => true) => {
        if (copying) return copying;
        const existing = get().copyTask;
        if (get().closing || existing && !existing.note && existing.request.operationId !== request.operationId) return Promise.resolve(false);
        const fixed = existing?.request.operationId === request.operationId ? existing.request : structuredClone(request);
        set({ copyTask: { request: fixed, busy: true, error: null, note: null } });
        copying = (async () => {
          try {
            await repository.stageCopy(fixed);
            const ids = await recoveryResources({ draft: fixed.draft, noteId: fixed.originId, localVersion: 0 });
            if (!canSubmit()) throw new Error('原授权或确认快照已变化，未提交副本；固定意图保留，请在可信界面重新审阅');
            // Native transaction validates grants and attaches assets. No source session is reset.
            const note = await repository.copyDocument(fixed, ids);
            await repository.resolveCopy(fixed);
            set({ copyTask: { request: fixed, busy: false, error: null, note } });
            await get().refresh(); return true;
          } catch (error) {
            set({ copyTask: { request: fixed, busy: false, note: null, error: '副本结果尚未确认。请核实并重试原任务；原草稿仍保留。', detail: error instanceof Error ? error.message : String(error) } }); return false;
          } finally { copying = null; }
        })();
        return copying;
      },
flushCopies: async () => { if (copying) await copying; return !get().copyTask?.error; },
loadCopyIntent: async () => {
        const request = await repository.pendingCopy();
        if (request) set({ copyTask: { request, busy: false, note: null, error: '发现上次未确认的副本任务。请在文件菜单核实并重试原任务，固定草稿已保留。' } });
      }
};
}
