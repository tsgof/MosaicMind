import type { SaveIntent } from '../domain/draftRecovery';
import { createStore } from 'zustand/vanilla';
import { errorMessage, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';
import { markdownContent } from '../domain/noteContent';
import { DocumentSession } from '../editor/documentSession';
import { createSaveCoordinator } from '../editor/saveCoordinator';
import { defaultOrganization, type NoteCursor, type NoteFolder, type NoteOrganization } from '../domain/organization';
import { createMarkdownImport, type ImportTarget, type MarkdownFilePort, type MarkdownImportStore } from '../services/markdownImport';
import { createResourceTasks, type ResourceFiles, type ResourceTaskStore } from '../services/documentResources';
import type { ResourceBackend } from '../domain/documentResources';
import { createDocumentExport, type DocumentExportStore, type ExportFiles } from '../services/documentExport';
import { createDraftRecovery, recoveryResources, type DraftRecovery } from '../services/draftRecovery';
import type { DraftPort, DraftRecord } from '../domain/draftRecovery';
import type { HistoryDetail } from '../domain/noteHistory';
import type { DocumentCopy, DocumentOrigin } from '../domain/documentFiles';
import type { NoteListFilter, NotePage } from '../domain/organization';
import { legacyMarkdown } from '../services/legacyMarkdown';

export interface WorkspaceState {
  documentOrigin(id: string): Promise<DocumentOrigin | null>;
  recentNotes: NoteSummary[];
  recentError: string | null;
  refreshRecent(): Promise<void>;
  clearRecent(): Promise<void>;
  listDocuments(filter: NoteListFilter, cursor?: NoteCursor | null): Promise<NotePage>;
  documentFolders(projectId: string | null): Promise<NoteFolder[]>;
  closeNote(): Promise<void>;
  captureCopy(conversion?: boolean): DocumentCopy | null;
  copyTask: { request: DocumentCopy; busy: boolean; note: Note | null; error: string | null; detail?: string } | null;
  copyDocument(request: DocumentCopy, canSubmit?: () => boolean): Promise<boolean>;
  flushCopies(): Promise<boolean>;
  assetImportPending: Promise<void> | null;
  flushAssetImports(): Promise<boolean>;
  loadCopyIntent(): Promise<void>;
  draftRecovery: DraftRecovery | null;
  recoveryHold: boolean;
  restoreHistory(detail: HistoryDetail, expected: { sessionId: string; revision: number; version: number }): Promise<boolean>;
  restoreDraft(sessionId: string, copy: boolean): Promise<void>;
  checkpointDraft(): Promise<boolean>;
  setComposition(composing: boolean): void;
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
  createSavedDocument(draft: NoteDraft, operationId: string, target?: ImportTarget): Promise<Note>;
  openNote(id: string): Promise<void>;
  edit(draft: NoteDraft): void;
  acceptEditorUpdate(draft: NoteDraft): void;
  reportEditorError(): void;
  save(explicit?: boolean): Promise<boolean>;
  saveExternal(operationId: string, fixed?: SaveIntent, canSubmit?: () => boolean): Promise<boolean>;
  saveAsNew(): Promise<void>;
  setDeleted(deleted: boolean, target?: { id: string; revision: number }): Promise<void>;
  retry(): Promise<void>;
  dispose(): void;
}

export function createWorkspaceStore(repository: NoteRepository, debounceMs = 600, markdownFiles?: MarkdownFilePort, resources?: { backend: ResourceBackend; files?: ResourceFiles }, exportFiles?: ExportFiles, draftOptions?: { port: DraftPort; verifyResource?(noteId: string, id: string): Promise<void>; resources?(record: DraftRecord): Promise<string[]> }) {
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let listRequest = 0;
  let folderRequest = 0;
  let organizationRetry: (() => Promise<void>) | null = null;
  let organizationPending: Promise<void> = Promise.resolve();
  let organizationFailed = false;
  let retryAction: (() => Promise<unknown>) | null = null;
  let copying: Promise<boolean> | null = null;
  let pendingCreate: { operationId: string; projectId: string | null; folderId: string | null } | null = null;

  const store = createStore<WorkspaceState>((set, get) => {
    const recovery = draftOptions ? createDraftRecovery(repository, draftOptions.port) : null;
    const select = (note: Note | null) => {
      coordinator.reset();
      const session = note ? new DocumentSession(note) : null;
      recovery?.track(session, note);
      set({ active: note, session, draft: session?.draft ?? null, saveStatus: 'saved', editorInvalid: false, recoveryHold: false,
        ...(note ? { organizations: { ...get().organizations, [note.id]: get().organizations[note.id] ?? defaultOrganization() } } : {}) });
    };
    const fail = (error: unknown, action: () => Promise<unknown>) => {
      retryAction = action;
      set({ error: errorMessage(error) });
    };
    const coordinator = createSaveCoordinator(repository, {
      session: () => get().session,
      invalid: () => get().editorInvalid || !!get().session?.composing,
      recovery: recovery ?? undefined,
      status: saveStatus => set({ saveStatus }),
      committed: (active, saveStatus) => set({ active, saveStatus, error: get().editorInvalid ? get().error : null,
        recentNotes: get().recentNotes.map(note => note.id === active.id ? { ...note, title: active.title, updatedAt: active.updatedAt, revision: active.revision } : note) }),
      failed: error => fail(error, get().save),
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
      closeNote: async () => navigate(async () => { if (!(await get().checkpointDraft())) { set({ error: '草稿检查点未确认，当前文档保持打开。' }); return; } select(null); }, get().closeNote),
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
      },
      draftRecovery: recovery, recoveryHold: false,
      restoreHistory: async (detail, expected) => {
        const state = get(), prior = state.session, note = state.active;
        if (!recovery || !prior || !note || state.busy || state.closing || state.editorInvalid || prior.composing ||
          state.saveStatus !== 'saved' || prior.recoveryHold || coordinator.isSaving() || coordinator.hasConflict() ||
          prior.localVersion !== prior.committedVersion || prior.sessionId !== expected.sessionId ||
          prior.baseRevision !== expected.revision || prior.localVersion !== expected.version ||
          detail.noteId !== note.id || !detail.content || detail.issue || detail.content.format !== 'markdown' || note.content.format !== 'markdown' || note.deletedAt) {
          set({ error: '当前草稿或保存状态已变化；请保留现有输入，先处理保存/冲突或恢复暂停，再重新确认历史恢复。' }); return false;
        }
        // No await before fixing the request. Repository validates external identity/revision in
        // the atomic save; never refresh expectedRevision and force a restore through a conflict.
        const session = new DocumentSession(note);
        session.apply({ title: detail.title, content: structuredClone(detail.content), ...(note.projectId !== undefined ? { projectId: note.projectId } : {}) });
        session.historyRestore = { versionId: detail.id, revision: detail.revision, createdAt: note.createdAt, projectId: note.projectId ?? null, raw: detail.raw };
        coordinator.reset(); coordinator.restore(session.capture()); recovery.track(session, note);
        set({ session, draft: session.draft, saveStatus: 'dirty', error: null });
        return coordinator.flush();
      },
      checkpointDraft: async () => recovery ? recovery.flush() : true,
      setComposition: composing => {
        const session = get().session;
        if (!session) return;
        session.composing = composing;
        set({ session });
        if (composing) coordinator.cancel();
        else { recovery?.changed(session); if (session.localVersion !== session.committedVersion) coordinator.schedule(); }
      },
      restoreDraft: async (sessionId, copy) => {
        if (!recovery || get().busy || get().closing || get().session?.composing) return;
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
          set({ active: note, session, draft: session.draft, saveStatus: 'dirty', recoveryHold: true, editorInvalid: false,
            view: 'notes', error: null, organizations: { ...get().organizations, [note.id]: organization } });
          await get().refresh();
        } catch { set({ error: '恢复尚未完成：文档、副本、资源或检查点无法核实；原记录已保留，请重新核对。已有副本不会重复创建。' }); }
        finally { set({ busy: false }); await recovery.store.getState().scan(); }
      },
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
      initialize: async () => { await Promise.all([get().refresh(), get().refreshFolders(), get().refreshRecent(), get().loadCopyIntent(), recovery?.store.getState().scan()]); },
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
        await Promise.all([get().refresh(), get().refreshFolders(), get().refreshRecent()]);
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
          const note = await repository.get(id);
          const organization = await repository.getOrganization(id);
          set({ organizations: { ...get().organizations, [id]: organization }, rowErrors: { ...get().rowErrors, [id]: '' }, organizationError: null });
          select(note);
          await repository.recordRecent(id).catch(() => set({ recentError: '最近记录写入失败，文档已打开。' }));
          await get().refreshRecent();
        } catch (error) {
          set({ error: '文档无法打开，原文档和草稿仍保留。请重试或检查数据库连接。', rowErrors: { ...get().rowErrors, [id]: `记录 ${id} 无法打开；原始数据已保留，可重试。${error instanceof Error && error.name === 'RepositoryError' ? errorMessage(error) : '请检查数据库连接。'}` } });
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
          if (get().active?.id === fixedTarget.id) select(null);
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
