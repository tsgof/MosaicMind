import { createStore } from 'zustand/vanilla';
import type { ResourceBackend } from '../domain/documentResources';
import { markdownContent } from '../domain/noteContent';
import { errorMessage,RepositoryError,type Note } from '../domain/notes';
import { defaultOrganization } from '../domain/organization';
import { DocumentSession } from '../editor/documentSession';
import { pendingDocumentEdit } from '../editor/pendingDocumentEdits';
import { createSaveCoordinator } from '../editor/saveCoordinator';
import type { NoteRepository } from '../repositories/noteRepository';
import { createDocumentExport,type ExportFiles } from '../services/documentExport';
import { createResourceTasks,type ResourceFiles } from '../services/documentResources';
import { createDraftRecovery } from '../services/draftRecovery';
import { createMarkdownImport,type MarkdownFilePort } from '../services/markdownImport';
import { defaultTabMode, initialDocumentTabs, updateWorkspaceProject, replaceDocumentTab, workspaceDocumentTabCommands, type OpenDocumentTab } from './workspaceDocumentTabs';
import { workspaceCopies } from './workspaceCopies';
import { workspaceRecovery } from './workspaceRecovery';
import type { WorkspaceDraftOptions,WorkspaceState } from './workspaceTypes';
export type { WorkspaceDraftOptions,WorkspaceState } from './workspaceTypes';

export function createWorkspaceStore(repository: NoteRepository, debounceMs = 600, markdownFiles?: MarkdownFilePort, resources?: { backend: ResourceBackend; files?: ResourceFiles }, exportFiles?: ExportFiles, draftOptions?: WorkspaceDraftOptions) {
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let listRequest = 0;
  let folderRequest = 0;
  let organizationRetry: (() => Promise<void>) | null = null;
  let organizationPending: Promise<void> = Promise.resolve();
  let organizationFailed = false;
  let retryAction: (() => Promise<unknown>) | null = null;
  let pendingCreate: { operationId: string; projectId: string | null; folderId: string | null } | null = null;

  const store = createStore<WorkspaceState>((set, get) => {
    const recovery = draftOptions ? createDraftRecovery(repository, draftOptions.port) : null;
    const select = (note: Note | null, cached?: OpenDocumentTab, removeId?: string) => {
      coordinator.reset();
      const session = note ? cached?.session ?? new DocumentSession(note) : null;
      const editorMode = cached?.mode ?? defaultTabMode;
      recovery?.track(session, note);
      set({ active: note, session, draft: session?.draft ?? null, saveStatus: 'saved', saveProblem: null, editorMode, editorInvalid: false, recoveryHold: false,
        documentTabs: replaceDocumentTab(get(), note && session ? { note, session, mode: editorMode } : null, removeId),
        ...(note ? { organizations: { ...get().organizations, [note.id]: get().organizations[note.id] ?? defaultOrganization() } } : {}) });
    };
    const fail = (error: unknown, action: () => Promise<unknown>) => {
      retryAction = action;
      set({ error: errorMessage(error) });
    };
    const coordinator = createSaveCoordinator(repository, {
      session: () => get().session,
      invalid: () => get().editorInvalid || !!get().session?.composing,
      invalidDocument: () => get().editorInvalid,
      recovery: recovery ?? undefined,
      status: saveStatus => set({ saveStatus }),
      committed: (active, saveStatus) => set({ active, saveStatus, saveProblem: null, error: get().editorInvalid ? get().error : null,
        recentNotes: get().recentNotes.map(note => note.id === active.id ? { ...note, title: active.title, updatedAt: active.updatedAt, revision: active.revision } : note) }),
      failed: error => { set({ saveProblem: error instanceof RepositoryError && error.kind === 'conflict' ? 'conflict' : 'verify' }); fail(error, get().save); },
      refreshed: () => { void get().refresh(); },
    }, debounceMs);
    const navigate = async (action: () => Promise<void>, retry: () => Promise<unknown>) => {
      if (get().busy || get().closing || get().session?.composing) return;
      set({ busy: true });
      try {
        if (!(await get().save())) return;
        set({ error: null });
        await action();
      } catch (error) { fail(error, retry); }
      finally { set({ busy: false }); }
    };
    const { loadTab, closeDocumentTab } = workspaceDocumentTabCommands({ get, set, repository, navigate, select });
    const filter = () => {
      const { query, view, projectId, folderId, favoritesOnly } = get();
      return { query, view, ...(projectId !== undefined ? { projectId } : {}), ...(folderId !== undefined ? { folderId } : {}), favoritesOnly };
    };
    const invalidateList = () => {
      clearTimeout(searchTimer);
      ++listRequest;
      set({ notes: [], nextCursor: null, listError: null, loading: true, loadingMore: false, rowErrors: {} });
    };
    const organize = (action: () => Promise<void>): Promise<void> => {
      if (get().closing || get().organizationBusy) return Promise.resolve();
      const context = { projectId: get().projectId, activeId: get().active?.id, filter: JSON.stringify(filter()) };
      const current = () => context.projectId === get().projectId && context.activeId === get().active?.id && context.filter === JSON.stringify(filter());
      set({ organizationBusy: true, organizationError: null });
      organizationPending = (async () => {
      try {
        await action();
        organizationFailed = false;
        organizationRetry = null;
        if (current()) set({ organizationError: null });
      } catch (error) {
        organizationFailed = true;
        if (current()) {
          organizationRetry = () => current() ? organize(action) : Promise.resolve();
          set({ organizationError: errorMessage(error) });
        }
      } finally { set({ organizationBusy: false }); }
      })();
      return organizationPending;
    };

    return {
      ...(repository.navigation ? { navigationRepository: repository.navigation } : {}),
      documentOrigin: id => repository.documentOrigin(id),
      recentNotes: [], recentError: null, copyTask: null, assetImportPending: null,
      flushAssetImports: async () => { try { await get().assetImportPending; return true; } catch { return false; } },
      listDocuments: (filter, cursor) => repository.listPage(filter, cursor),
      documentFolders: projectId => repository.listFolders(projectId),
      refreshRecent: async () => {
        const projectId = get().projectId;
        try { const recentNotes = await repository.recent(projectId); if (get().projectId === projectId) set({ recentNotes, recentError: null }); }
        catch { set({ recentError: '最近记录读取失败，可重试；文档未改动。' }); }
      },
      clearRecent: async () => { try { await repository.clearRecent(get().projectId); await get().refreshRecent(); } catch { set({ recentError: '最近记录清理失败，请重试。' }); } },
      closeNote: async () => { const id = get().active?.id; if (id) await closeDocumentTab(id); },
      closeDocumentTab,
      ...initialDocumentTabs(set, get),
...workspaceCopies({get,set,repository}),
      draftRecovery: recovery, recoveryHold: false,
...workspaceRecovery({get,set,repository, coordinator, recovery, draftOptions}),
      documentExport: createDocumentExport(() => {
        const { active, draft, session, saveStatus, closing, busy, editorInvalid } = get();
        if (closing || busy || editorInvalid || !active || !session || draft?.content.format !== 'markdown') return null;
        return { noteId: active.id, projectId: active.projectId ?? null, version: session.localVersion, revision: session.baseRevision,
          title: draft.title, source: draft.content.source, bom: draft.content.textFormat.bom, eol: draft.content.textFormat.eol,
          status: saveStatus === 'saved' ? '已保存版本' : saveStatus === 'saving' ? '保存中的可见草稿' : saveStatus === 'error' ? '保存失败或冲突的可见草稿' : '未保存的可见草稿' };
      }, () => get().closing, exportFiles),
      markdownImport: createMarkdownImport(repository, () => get().refresh(), markdownFiles, () => get().closing),
      resourceTasks: createResourceTasks(resources?.backend, () => {
        const { active, draft, session, closing, busy, view } = get();
        return !closing && !busy && view !== 'trash' && active && session && !active.deletedAt && draft?.content.format === 'markdown' ? { noteId: active.id, projectId: active.projectId ?? null, title: draft.title, sessionId: session.sessionId } : null;
      }, () => get().closing, resources?.files),
      projectId: undefined, notes: [], active: null, session: null, draft: null, query: '', view: 'notes', busy: false, closing: false, loading: false,
      saveStatus: 'saved', editorInvalid: false, error: null,
      loadingMore: false, nextCursor: null, listError: null, folderId: undefined, favoritesOnly: false,
      folders: [], foldersLoading: false, foldersError: null, organizationBusy: false, organizationError: null, organizations: {}, rowErrors: {},
      initialize: async () => { await Promise.all([get().refresh(), get().refreshFolders(), get().refreshRecent(), get().loadCopyIntent(), recovery?.store.getState().scan()]); },
      refresh: async () => {
        clearTimeout(searchTimer);
        const request = ++listRequest;
        set({ loading: true, loadingMore: false, nextCursor: null, listError: null, notes: [] });
        try {
          const requestFilter = filter();
          if (requestFilter.query.trim() && requestFilter.projectId === undefined) return;
          const page = await repository.listPage(requestFilter);
          if (request === listRequest) set({ notes: page.items, nextCursor: page.nextCursor });
        } catch { if (request === listRequest) set({ listError: '笔记列表查询失败。请重试；若项目和文件夹也无法读取，请检查数据库连接。' }); }
        finally { if (request === listRequest) set({ loading: false }); }
      },
      loadMore: async () => {
        const cursor = get().nextCursor;
        if (!cursor || get().loading || get().loadingMore) return;
        const request = listRequest;
        set({ loadingMore: true, listError: null });
        try {
          const page = await repository.listPage(filter(), cursor);
          if (request === listRequest) {
            const known = new Set(get().notes.map(note => note.id));
            set({ notes: [...get().notes, ...page.items.filter(note => !known.has(note.id))], nextCursor: page.nextCursor });
          }
        } catch { if (request === listRequest) set({ listError: '加载更多失败，请重试。已加载的记录仍可使用。' }); }
        finally { if (request === listRequest) set({ loadingMore: false }); }
      },
      setQuery: query => {
        set({ query });
        invalidateList();
        searchTimer = setTimeout(() => { void get().refresh(); }, 180);
      },
      setProjectId: projectId => updateWorkspaceProject(get, set, projectId, navigate, select),
      setView: async view => {
        if (get().closing) return;
        set({ view, query: '' });
        invalidateList();
        await get().refresh();
      },
      setFolder: async folderId => { set({ folderId }); invalidateList(); await get().refresh(); },
      setFavoritesOnly: async favoritesOnly => { set({ favoritesOnly }); invalidateList(); await get().refresh(); },
      refreshFolders: async () => {
        const request = ++folderRequest;
        const projectId = get().projectId;
        if (projectId === undefined) { set({ folders: [], foldersLoading: false }); return; }
        set({ foldersLoading: true, foldersError: null });
        try {
          const folders = await repository.listFolders(projectId);
          if (request === folderRequest) set({ folders, foldersError: null });
        } catch {
          if (request === folderRequest) {
            set({ foldersError: '文件夹查询失败，请重试。' });
          }
        } finally { if (request === folderRequest) set({ foldersLoading: false }); }
      },
      createFolder: async name => {
        const projectId = get().projectId;
        if (projectId === undefined) return;
        const id = crypto.randomUUID();
        await organize(async () => { await repository.createFolder(projectId, name, id); await get().refreshFolders(); });
      },
      renameFolder: async (id, name) => {
        const projectId = get().projectId;
        if (projectId === undefined) return;
        await organize(async () => { await repository.renameFolder(id, projectId, name); await get().refreshFolders(); });
      },
      deleteFolder: async id => {
        const projectId = get().projectId;
        if (projectId === undefined) return;
        await organize(async () => {
          await repository.deleteFolder(id, projectId);
          const organizations = Object.fromEntries(Object.entries(get().organizations).map(([key, value]) => [key, value.folderId === id ? { ...value, folderId: null } : value]));
          set({ organizations, ...(get().projectId === projectId && get().folderId === id ? { folderId: undefined } : {}) });
          await Promise.all([get().refresh(), get().refreshFolders()]);
        });
      },
      organizeNote: async (id, patch) => organize(async () => {
        await repository.organize(id, { ...patch });
        const value = await repository.getOrganization(id);
        set({ organizations: { ...get().organizations, [id]: value } });
        await get().refresh();
      }),
      retryOrganization: async () => { await organizationRetry?.(); },
      dismissOrganizationError: () => { if (!get().organizationBusy) { organizationFailed = false; organizationRetry = null; set({ organizationError: null }); } },
      flushOrganization: async () => { await organizationPending; return !organizationFailed || get().organizationError === null; },
      createSavedDocument: async (draft, operationId, target) => {
        if (get().closing) throw new Error('Workspace closing');
        const note = await repository.create(draft, operationId, target);
        await get().refresh();
        return note;
      },
      createNote: async () => {
        if (get().busy || get().closing || get().session?.composing) return;
        pendingCreate ??= { operationId: crypto.randomUUID(), projectId: get().projectId ?? null, folderId: get().folderId ?? null };
        const { operationId, projectId, folderId } = pendingCreate;
        const perform = () => navigate(async () => {
        const note = await get().createSavedDocument({ projectId, title: '', content: markdownContent() }, operationId, { projectId, folderId });
        pendingCreate = null;
        set({ view: 'notes', query: '' });
        set({ favoritesOnly: false, organizations: { ...get().organizations, [note.id]: { folderId, favorite: false } } });
        select(note);
        await repository.recordRecent(note.id).catch(() => set({ recentError: '最近记录写入失败，文档已创建。' }));
        await get().refreshRecent();
        await get().refresh();
        }, perform);
        await perform();
      },
      openNote: async id => { if (get().active?.id !== id) await navigate(async () => {
        try {
          const { note, cached } = await loadTab(id);
          const organization = await repository.getOrganization(id);
          set({ organizations: { ...get().organizations, [id]: organization }, rowErrors: { ...get().rowErrors, [id]: '' }, organizationError: null });
          select(note, cached);
          await repository.recordRecent(id).catch(() => set({ recentError: '最近记录写入失败，文档已打开。' }));
          await get().refreshRecent();
        } catch (error) {
          set({ error: error instanceof RepositoryError && error.kind === 'conflict' ? error.message : '文档无法打开，原文档和草稿仍保留。请重试或检查数据库连接。', rowErrors: { ...get().rowErrors, [id]: `记录 ${id} 无法打开；原始数据已保留，可重试。${error instanceof Error && error.name === 'RepositoryError' ? errorMessage(error) : '请检查数据库连接。'}` } });
        }
      }, () => get().openNote(id)); },
      edit: draft => {
        if (!get().active || get().active?.deletedAt || get().busy || get().closing) return;
        const session = get().session;
        if (!session) return;
        session.apply(draft);
        recovery?.changed(session);
        set({ draft: session.draft, saveStatus: get().editorInvalid || coordinator.hasConflict() ? 'error' : 'dirty' });
        coordinator.schedule();
      },
      acceptEditorUpdate: draft => {
        if (get().busy || get().closing || get().active?.deletedAt) return;
        set({ editorInvalid: false, error: coordinator.hasConflict() ? get().error : null });
        get().edit(draft);
      },
      reportEditorError: () => {
        coordinator.cancel();
        set({ editorInvalid: true, saveStatus: 'error', error: '正文包含暂不支持的格式，尚未保存。请撤销最近的粘贴或编辑；在格式恢复前，窗口会阻止关闭。' });
      },
      save: explicit => {
        const session = get().session;
        const pending = pendingDocumentEdit(session);
        if (pending) { set({ error: pending }); return Promise.resolve(false); }
        if (explicit && session && !session.composing) { session.recoveryHold = false; set({ recoveryHold: false }); }
        if (session?.recoveryHold) { set({ error: '恢复内容仍为当前草稿，尚未保存正文。请点击“保存恢复草稿”或使用 Ctrl+S 明确保存。' }); return Promise.resolve(false); }
        return coordinator.flush();
      },
      saveExternal: (operationId, fixed, canSubmit) => {
        if (get().recoveryHold || coordinator.isSaving()) return Promise.resolve(false);
        return coordinator.flush(operationId, fixed, canSubmit);
      },
      saveAsNew: async () => {
        const request = get().copyTask && !get().copyTask!.note ? get().copyTask!.request : get().captureCopy();
        if (request) await get().copyDocument(request);
      },
      setDeleted: async (deleted, target) => {
        const fixedTarget = target ?? get().active;
        if (!fixedTarget) return;
        const operationId = crypto.randomUUID();
        let revision: number | undefined;
        const perform = () => navigate(async () => {
          // Saving may advance this same note; never substitute another active note's ID.
          revision ??= get().active?.id === fixedTarget.id ? get().active!.revision : fixedTarget.revision;
          await repository.setDeleted(fixedTarget.id, deleted, revision, operationId);
          if (get().active?.id === fixedTarget.id) select(null, undefined, fixedTarget.id);
          else set({ documentTabs: get().documentTabs.filter(tab => tab.note.id !== fixedTarget.id) });
          await get().refresh();
        }, perform);
        await perform();
      },
      retry: async () => { if (!coordinator.hasConflict()) set({ error: null }); await retryAction?.(); },
      dispose: () => { coordinator.cancel(); recovery?.dispose(); clearTimeout(searchTimer); ++listRequest; ++folderRequest; },
    };
  });
  return store;
}

export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
