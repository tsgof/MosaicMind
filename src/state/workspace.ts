import { createStore } from 'zustand/vanilla';
import { emptyDocument, errorMessage, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from '../repositories/noteRepository';

export interface WorkspaceState {
  projectId: string | null | undefined;
  notes: NoteSummary[];
  active: Note | null;
  draft: NoteDraft | null;
  query: string;
  view: NoteView;
  busy: boolean;
  closing: boolean;
  loading: boolean;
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

export function createWorkspaceStore(repository: NoteRepository, debounceMs = 600) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let draftVersion = 0;
  let savedVersion = 0;
  let listRequest = 0;
  let saving: Promise<boolean> | null = null;
  let retryAction: (() => Promise<unknown>) | null = null;
  let pendingSave: { id: string; draft: NoteDraft; revision: number; version: number; operationId: string } | null = null;

  const store = createStore<WorkspaceState>((set, get) => {
    const select = (note: Note | null) => {
      draftVersion = 0;
      savedVersion = 0;
      pendingSave = null;
      set({ active: note, draft: note ? { ...(note.projectId !== undefined ? { projectId: note.projectId } : {}), title: note.title, document: note.document, plainText: note.plainText } : null, saveStatus: 'saved', editorInvalid: false });
    };
    const fail = (error: unknown, action: () => Promise<unknown>) => {
      retryAction = action;
      set({ error: errorMessage(error) });
    };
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

    return {
      projectId: undefined, notes: [], active: null, draft: null, query: '', view: 'notes', busy: false, closing: false, loading: false,
      saveStatus: 'saved', editorInvalid: false, error: null,
      initialize: async () => { await get().refresh(); },
      refresh: async () => {
        const request = ++listRequest;
        set({ loading: true });
        try {
          const notes = await repository.list(get().query, get().view, get().projectId);
          if (request === listRequest) set({ notes });
        } catch (error) { if (request === listRequest) fail(error, get().refresh); }
        finally { if (request === listRequest) set({ loading: false }); }
      },
      setQuery: query => {
        set({ query, loading: true });
        ++listRequest;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { void get().refresh(); }, 180);
      },
      setProjectId: async projectId => {
        if (get().busy || get().closing) return;
        if (!(await get().save())) return;
        set({ projectId, query: '' });
        select(null);
        await get().refresh();
      },
      setView: async view => navigate(async () => {
        clearTimeout(searchTimer);
        set({ view, query: '' });
        select(null);
        await get().refresh();
      }, () => get().setView(view)),
      createNote: async () => {
        const operationId = crypto.randomUUID();
        const perform = () => navigate(async () => {
        const projectId = get().projectId;
        const note = await repository.create({ ...(projectId !== undefined ? { projectId } : {}), title: '', document: emptyDocument(), plainText: '' }, operationId);
        set({ view: 'notes', query: '' });
        select(note);
        await get().refresh();
        }, perform);
        await perform();
      },
      openNote: async id => navigate(async () => { select(await repository.get(id)); }, () => get().openNote(id)),
      edit: draft => {
        if (!get().active || get().active?.deletedAt || get().busy || get().closing) return;
        draftVersion += 1;
        set({ draft, saveStatus: get().editorInvalid ? 'error' : 'dirty' });
        clearTimeout(timer);
        if (!get().editorInvalid) timer = setTimeout(() => { void get().save(); }, debounceMs);
      },
      acceptEditorUpdate: draft => {
        if (get().busy || get().closing || get().active?.deletedAt) return;
        set({ editorInvalid: false, error: null });
        get().edit(draft);
      },
      reportEditorError: () => {
        clearTimeout(timer);
        set({ editorInvalid: true, saveStatus: 'error', error: '正文包含暂不支持的格式，尚未保存。请撤销最近的粘贴或编辑；在格式恢复前，窗口会阻止关闭。' });
      },
      save: async () => {
        clearTimeout(timer);
        if (get().editorInvalid) return false;
        if (saving) return saving;
        saving = (async () => {
          while (draftVersion !== savedVersion) {
            if (get().editorInvalid) return false;
            const { active, draft } = get();
            if (!active || !draft || active.deletedAt) return true;
            const pending = pendingSave ?? { id: active.id, draft: structuredClone(draft), revision: active.revision, version: draftVersion, operationId: crypto.randomUUID() };
            pendingSave = pending;
            const version = pending.version;
            set({ saveStatus: 'saving' });
            try {
              const note = await repository.save(pending.id, pending.draft, pending.revision, pending.operationId);
              pendingSave = null;
              savedVersion = version;
              set({ active: note, saveStatus: get().editorInvalid ? 'error' : version === draftVersion ? 'saved' : 'dirty', error: get().editorInvalid ? get().error : null });
            } catch (error) {
              set({ saveStatus: 'error' });
              fail(error, get().save);
              return false;
            }
          }
          return true;
        })();
        const result = await saving;
        saving = null;
        if (result) void get().refresh();
        return result;
      },
      saveAsNew: async () => {
        if (get().busy || get().closing || !get().draft || saving || get().editorInvalid) return;
        const draft = structuredClone(get().draft);
        if (!draft) return;
        const operationId = crypto.randomUUID();
        const capturedVersion = draftVersion;
        const perform = async () => {
        if (get().busy || get().closing) return;
        set({ busy: true });
        clearTimeout(timer);
        try {
          const note = await repository.create(draft, operationId);
          const newerDraft = draftVersion !== capturedVersion ? get().draft : null;
          select(note);
          if (newerDraft) {
            draftVersion++;
            set({ draft: newerDraft, saveStatus: 'dirty' });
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
      retry: async () => { set({ error: null }); await retryAction?.(); },
      dispose: () => { clearTimeout(timer); clearTimeout(searchTimer); ++listRequest; },
    };
  });
  return store;
}

export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
