import { createStore } from 'zustand/vanilla';
import { errorMessage, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { markdownContent } from '../domain/noteContent';
import { DocumentSession } from '../editor/documentSession';
import { createSaveCoordinator } from '../editor/saveCoordinator';
import { defaultOrganization, type NoteCursor, type NoteFolder, type NoteOrganization } from '../domain/organization';
import { createMarkdownImport, type MarkdownFilePort, type MarkdownImportStore } from '../services/markdownImport';
import { createResourceTasks, type ResourceFiles, type ResourceTaskStore } from '../services/documentResources';
import type { ResourceBackend } from '../domain/documentResources';
import { createDocumentExport, type DocumentExportStore, type ExportFiles } from '../services/documentExport';

export interface WorkspaceState {
  markdownImport: MarkdownImportStore;
  resourceTasks: ResourceTaskStore;
  documentExport: DocumentExportStore;
  projectId: string | null | undefined;
  notes: NoteSummary[];
  active: Note | null;
  draft: NoteDraft | null;
  session: DocumentSession | null;
  query: string;
  view: NoteView;
  busy: boolean;
  closing: boolean;
  loading: boolean;
  loadingMore: boolean;
  nextCursor: NoteCursor | null;
  listError: string | null;
  folderId: string | null | undefined;
  favoritesOnly: boolean;
  folders: NoteFolder[];
  foldersLoading: boolean;
  foldersError: string | null;
  organizationBusy: boolean;
  organizationError: string | null;
  organizations: Record<string, NoteOrganization>;
  rowErrors: Record<string, string>;
  loadMore(): Promise<void>;
  setFolder(folderId: string | null | undefined): Promise<void>;
  setFavoritesOnly(value: boolean): Promise<void>;
  refreshFolders(): Promise<void>;
  createFolder(name: string): Promise<void>;
  renameFolder(id: string, name: string): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  organizeNote(id: string, patch: Partial<NoteOrganization>): Promise<void>;
  retryOrganization(): Promise<void>;
  dismissOrganizationError(): void;
  flushOrganization(): Promise<boolean>;
  saveStatus: 'saved' | 'dirty' | 'saving' | 'error';
  editorInvalid: boolean;
  error: string | null;
  initialize(): Promise<void>;
  setProjectId(projectId: string | null): Promise<void>;
  refresh(): Promise<void>;
  setQuery(query: string): void;
  setView(view: NoteView): Promise<void>;
  createNote(): Promise<void>;
  openNote(id: string): Promise<void>;
  edit(draft: NoteDraft): void;
  acceptEditorUpdate(draft: NoteDraft): void;
  reportEditorError(): void;
  save(): Promise<boolean>;
  saveAsNew(): Promise<void>;
  setDeleted(deleted: boolean, target?: { id: string; revision: number }): Promise<void>;
  retry(): Promise<void>;
  dispose(): void;
}

export function createWorkspaceStore(repository: NoteRepository, debounceMs = 600, markdownFiles?: MarkdownFilePort, resources?: { backend: ResourceBackend; files?: ResourceFiles }, exportFiles?: ExportFiles) {
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let listRequest = 0;
  let folderRequest = 0;
  let organizationRetry: (() => Promise<void>) | null = null;
  let organizationPending: Promise<void> = Promise.resolve();
  let organizationFailed = false;
  let retryAction: (() => Promise<unknown>) | null = null;

  const store = createStore<WorkspaceState>((set, get) => {
    const select = (note: Note | null) => {
      coordinator.reset();
      const session = note ? new DocumentSession(note) : null;
      set({ active: note, session, draft: session?.draft ?? null, saveStatus: 'saved', editorInvalid: false,
        ...(note ? { organizations: { ...get().organizations, [note.id]: get().organizations[note.id] ?? defaultOrganization() } } : {}) });
    };
    const fail = (error: unknown, action: () => Promise<unknown>) => {
      retryAction = action;
      set({ error: errorMessage(error) });
    };
    const coordinator = createSaveCoordinator(repository, {
      session: () => get().session,
      invalid: () => get().editorInvalid,
      status: saveStatus => set({ saveStatus }),
      committed: (active, saveStatus) => set({ active, saveStatus, error: get().editorInvalid ? get().error : null }),
      failed: error => fail(error, get().save),
      refreshed: () => { void get().refresh(); },
    }, debounceMs);
    const navigate = async (action: () => Promise<void>, retry: () => Promise<unknown>) => {
      if (get().busy || get().closing) return;
      set({ busy: true });
      try {
        if (!(await get().save())) return;
        set({ error: null });
        await action();
      } catch (error) { fail(error, retry); }
      finally { set({ busy: false }); }
    };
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
        return !closing && !busy && view !== 'trash' && active && session && !active.deletedAt && draft?.content.format === 'markdown' ? { noteId: active.id, projectId: active.projectId ?? null, title: draft.title } : null;
      }, () => get().closing, resources?.files),
      projectId: undefined, notes: [], active: null, session: null, draft: null, query: '', view: 'notes', busy: false, closing: false, loading: false,
      saveStatus: 'saved', editorInvalid: false, error: null,
      loadingMore: false, nextCursor: null, listError: null, folderId: undefined, favoritesOnly: false,
      folders: [], foldersLoading: false, foldersError: null, organizationBusy: false, organizationError: null, organizations: {}, rowErrors: {},
      initialize: async () => { await Promise.all([get().refresh(), get().refreshFolders()]); },
      refresh: async () => {
        clearTimeout(searchTimer);
        const request = ++listRequest;
        set({ loading: true, loadingMore: false, nextCursor: null, listError: null, notes: [] });
        try {
          const page = await repository.listPage(filter());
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
      setProjectId: async projectId => {
        if (get().busy || get().closing) return;
        set({ projectId, query: '', folderId: undefined, favoritesOnly: false, organizationError: null, folders: [], foldersError: null });
        invalidateList();
        await Promise.all([get().refresh(), get().refreshFolders()]);
      },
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
      createNote: async () => {
        const operationId = crypto.randomUUID();
        const perform = () => navigate(async () => {
        const projectId = get().projectId;
        const note = await repository.create({ ...(projectId !== undefined ? { projectId } : {}), title: '', content: markdownContent() }, operationId);
        set({ view: 'notes', query: '' });
        set({ folderId: undefined, favoritesOnly: false, organizations: { ...get().organizations, [note.id]: defaultOrganization() } });
        select(note);
        await get().refresh();
        }, perform);
        await perform();
      },
      openNote: async id => { if (get().active?.id !== id) await navigate(async () => {
        try {
          const note = await repository.get(id);
          const organization = await repository.getOrganization(id);
          set({ organizations: { ...get().organizations, [id]: organization }, rowErrors: { ...get().rowErrors, [id]: '' }, organizationError: null });
          select(note);
        } catch (error) {
          set({ rowErrors: { ...get().rowErrors, [id]: `记录 ${id} 无法打开；原始数据已保留，可重试。${error instanceof Error && error.name === 'RepositoryError' ? errorMessage(error) : '请检查数据库连接。'}` } });
        }
      }, () => get().openNote(id)); },
      edit: draft => {
        if (!get().active || get().active?.deletedAt || get().busy || get().closing) return;
        const session = get().session;
        if (!session) return;
        session.apply(draft);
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
      save: () => coordinator.flush(),
      saveAsNew: async () => {
        if (get().busy || get().closing || !get().draft || coordinator.isSaving() || get().editorInvalid) return;
        const draft = structuredClone(get().draft);
        if (!draft) return;
        const operationId = crypto.randomUUID();
        const capturedSession = get().session;
        const capturedVersion = capturedSession?.localVersion;
        const perform = async () => {
        if (get().busy || get().closing) return;
        set({ busy: true });
        coordinator.cancel();
        try {
          const note = await repository.create(draft, operationId);
          const newerDraft = capturedSession?.localVersion !== capturedVersion ? get().draft : null;
          select(note);
          if (newerDraft) {
            get().session?.apply(newerDraft);
            set({ draft: get().session!.draft, saveStatus: 'dirty' });
            coordinator.schedule();
          }
          set({ view: 'notes', query: '', error: null });
          await get().refresh();
        } catch (error) { fail(error, perform); }
        finally { set({ busy: false }); }
        };
        await perform();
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
          if (get().active?.id === fixedTarget.id) select(null);
          await get().refresh();
        }, perform);
        await perform();
      },
      retry: async () => { if (!coordinator.hasConflict()) set({ error: null }); await retryAction?.(); },
      dispose: () => { coordinator.cancel(); clearTimeout(searchTimer); ++listRequest; ++folderRequest; },
    };
  });
  return store;
}

export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
