import type { StoreApi } from 'zustand/vanilla';
import type { NoteRepository } from '../repositories/noteRepository';
import { RepositoryError, type Note } from '../domain/notes';
import type { DocumentSession } from '../editor/documentSession';
import type { DisplayMode } from '../editor/cherry/markdownDisplayModeOptions';
import type { WorkspaceState } from './workspaceTypes';

export interface OpenDocumentTab {
  note: Note;
  session: DocumentSession;
  mode: DisplayMode;
}

export const defaultTabMode: DisplayMode = 'split';

/** Open order is stable; an inactive entry is always a clean, confirmed session. */
export function replaceDocumentTab(state: WorkspaceState, next: OpenDocumentTab | null, removeId?: string) {
  if (!state.documentTabsEnabled) return state.documentTabs;
  const entries = state.documentTabs.filter(tab => tab.note.id !== removeId);
  const put = (entry: OpenDocumentTab) => {
    const index = entries.findIndex(tab => tab.note.id === entry.note.id);
    if (index < 0) entries.push(entry); else entries[index] = entry;
  };
  const { active, session, editorMode } = state;
  if (active && session && active.id !== removeId && active.id !== next?.note.id &&
      session.localVersion === session.committedVersion && !session.recoveryHold) {
    put({ note: active, session, mode: editorMode });
  }
  if (next) put(next);
  return entries;
}

export function adjacentDocumentTab(tabs: OpenDocumentTab[], note: Note) {
  const siblings = tabs.filter(tab => (tab.note.projectId ?? null) === (note.projectId ?? null));
  const index = siblings.findIndex(tab => tab.note.id === note.id);
  return index < 0 ? undefined : siblings[index + 1] ?? siblings[index - 1];
}

export function workspaceDocumentTabCommands({ get, set, repository, navigate, select }: {
  get(): WorkspaceState;
  set: StoreApi<WorkspaceState>['setState'];
  repository: NoteRepository;
  navigate(action: () => Promise<void>, retry: () => Promise<unknown>): Promise<void>;
  select(note: Note | null, cached?: OpenDocumentTab, removeId?: string): void;
}) {
  const loadTab = async (id: string) => {
    const note = await repository.get(id);
    const cached = get().documentTabs.find(tab => tab.note.id === id);
    if (cached && (cached.note.revision !== note.revision || cached.note.createdAt !== note.createdAt ||
        cached.note.deletedAt !== note.deletedAt || cached.note.projectId !== note.projectId)) {
      throw new RepositoryError('conflict', '此标签中的已保存文档已在别处变更。请关闭该标签，再从文档库重新打开。');
    }
    return { note, cached };
  };
  const closeDocumentTab = async (id: string): Promise<boolean> => {
    const state = get();
    if (state.busy || state.closing || state.session?.composing) return false;
    if (state.active?.id !== id) {
      if (!state.documentTabs.some(tab => tab.note.id === id)) return false;
      set({ documentTabs: state.documentTabs.filter(tab => tab.note.id !== id) });
      return true;
    }
    let closed = false;
    await navigate(async () => {
      if (!await get().checkpointDraft()) { set({ error: '草稿检查点未确认，当前文档保持打开。' }); return; }
      const neighbor = adjacentDocumentTab(get().documentTabs, state.active!);
      const next = neighbor ? await loadTab(neighbor.note.id) : null;
      select(next?.note ?? null, next?.cached, id);
      closed = true;
    }, () => closeDocumentTab(id));
    return closed;
  };
  return { loadTab, closeDocumentTab };
}

export function initialDocumentTabs(set: StoreApi<WorkspaceState>['setState'], get: () => WorkspaceState): Pick<WorkspaceState,
  'documentTabs' | 'documentTabsEnabled' | 'editorMode' | 'saveProblem' | 'enableDocumentTabs' | 'setEditorMode'> {
  return {
    documentTabs: [], documentTabsEnabled: false, editorMode: defaultTabMode, saveProblem: null,
    enableDocumentTabs: () => {
      if (get().documentTabsEnabled) return;
      const { active, session, editorMode } = get();
      set({ documentTabsEnabled: true, documentTabs: active && session ? [{ note: active, session, mode: editorMode }] : [] });
    },
    setEditorMode: (sessionId, editorMode) => { if (get().session?.sessionId === sessionId && get().editorMode !== editorMode) set({ editorMode }); },
  };
}

export async function updateWorkspaceProject(get: () => WorkspaceState, set: StoreApi<WorkspaceState>['setState'],
  projectId: WorkspaceState['projectId'], navigate: Parameters<typeof workspaceDocumentTabCommands>[0]['navigate'], select: (note: Note | null) => void) {
  const state = get();
  if (state.busy || state.closing) return;
  const update = () => set({ projectId, query: '', folderId: undefined, favoritesOnly: false, organizationError: null,
    folders: [], foldersError: null, notes: [], nextCursor: null, listError: null, loading: true, loadingMore: false });
  if (state.documentTabsEnabled && state.active && projectId !== state.projectId && (state.active.projectId ?? null) !== projectId) {
    await navigate(async () => { select(null); update(); }, () => updateWorkspaceProject(get, set, projectId, navigate, select));
    if (get().projectId !== projectId) return;
  } else update();
  await Promise.all([get().refresh(), get().refreshFolders(), get().refreshRecent()]);
}
