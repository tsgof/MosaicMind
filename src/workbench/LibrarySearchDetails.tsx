import type { NoteSummary } from '../domain/notes';
import type { NoteFolder } from '../domain/organization';
import { libraryFolderPath } from './libraryLocation';

function pathFor(note: NoteSummary, folders: readonly NoteFolder[]): string {
  if (note.folderId === null) return '未分类';
  if (!note.folderId) return '位置未确认';
  const path = note.projectId !== undefined ? libraryFolderPath(note.folderId, note.projectId, folders) : null;
  return path ?? (note.folderName ? '路径未确认 / ' + note.folderName : '路径未确认');
}

export function LibrarySearchDetails({ note, folders }: { note: NoteSummary; folders: readonly NoteFolder[] }) {
  const reason = note.issue
    ? '无法读取，请查看记录提示'
    : note.searchMatch?.kind === 'title'
      ? '标题匹配'
      : note.searchMatch?.kind === 'body'
        ? (note.searchMatch.preview ?? '正文匹配')
        : '匹配位置未确认';
  const details = `${pathFor(note, folders)} · ${reason}`;
  return (
    <span className="library-search-details" id={`library-hit-${note.id}`} title={details}>
      {details}
    </span>
  );
}
