import type { NoteSummary } from '../domain/notes';
import { type NoteFolder } from '../domain/organization';
import type { WorkspaceState } from '../state/workspace';

export function libraryFolderAncestors(folderId: string, projectId: string | null, folders: readonly NoteFolder[]) {
  const parts: NoteFolder[] = [],
    seen = new Set<string>();
  let id: string | null = folderId;
  while (id) {
    const folder = folders.find((item) => item.id === id && item.projectId === projectId);
    if (!folder || seen.has(id)) return null;
    seen.add(id);
    parts.unshift(folder);
    id = folder.parentId;
  }
  return parts;
}

export function libraryFolderPath(folderId: string | null, projectId: string | null, folders: readonly NoteFolder[]) {
  return folderId === null
    ? '未分类'
    : (libraryFolderAncestors(folderId, projectId, folders)
        ?.map((folder) => folder.name)
        .join(' / ') ?? null);
}

export interface LibraryLocation {
  note: NoteSummary;
  projectId: string | null;
  folderId: string | null;
  path: string;
  ancestors: readonly NoteFolder[];
}

export class LibraryLocationError extends Error {}

export async function locateLibraryDocument(
  workspace: Pick<WorkspaceState, 'listDocuments' | 'documentFolders'>,
  projectId: string | null,
  noteId: string,
): Promise<LibraryLocation> {
  const filter = { query: '', projectId, noteId };
  const {
    items: [note],
  } = await workspace.listDocuments({ ...filter, view: 'notes' });
  if (!note) {
    const trash = await workspace.listDocuments({ ...filter, view: 'trash' });
    throw new LibraryLocationError(trash.items.length ? '文档已移入回收站。' : '当前项目中找不到该文档。');
  }
  if (note.folderId === undefined || note.projectId !== projectId) throw new LibraryLocationError('无法核实文档归属。');
  const ancestors =
    note.folderId === null
      ? []
      : libraryFolderAncestors(note.folderId, projectId, await workspace.documentFolders(projectId));
  if (!ancestors) throw new LibraryLocationError('无法核实文档目录，请重试。');
  return {
    note,
    projectId,
    folderId: note.folderId,
    path: ancestors.map((folder) => folder.name).join(' / ') || '未分类',
    ancestors,
  };
}
