import type { SaveIntent } from './draftRecovery';
import { RepositoryError, type Note, type NoteDraft } from './notes';
import type { HistoryDetail, HistoryRestore } from './noteHistory';
import { decodeNoteContent, encodeNoteContent } from './noteContent';
import { prepareNote } from '../services/prepareNote';

export interface DocumentIdentity { noteId: string; createdAt: string; projectId: string | null }

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/** The same immutable request is used by autosave, history restore and journal
 * recovery. Derived HTML/AST/editor state never enters a persistent snapshot. */
export function fixedSaveIntent(intent: SaveIntent): SaveIntent {
  return freeze({ ...intent, draft: prepareNote(intent.draft).draft,
    ...(intent.historyRestore ? { historyRestore: structuredClone(intent.historyRestore) } : {}) });
}

export function sameDocumentBody(a: Pick<NoteDraft, 'title' | 'content'>, b: Pick<NoteDraft, 'title' | 'content'>) {
  return a.title === b.title && encodeNoteContent(a.content) === encodeNoteContent(b.content);
}

/** A different writer's head is never a receipt for this fixed operation. */
export function assertSaveReceipt(intent: SaveIntent, receipt: Note, identity?: DocumentIdentity) {
  if (receipt.id !== intent.id || receipt.revision !== intent.revision + 1 || receipt.deletedAt ||
    !sameDocumentBody(intent.draft, receipt) ||
    intent.draft.projectId !== undefined && (receipt.projectId ?? null) !== intent.draft.projectId ||
    identity && (receipt.id !== identity.noteId || receipt.createdAt !== identity.createdAt || (receipt.projectId ?? null) !== identity.projectId)) {
    throw new RepositoryError('storage', '保存回执与原始快照或文档身份不匹配；草稿与固定操作已保留，请核实原回执。');
  }
}

/** Validate the selected version before replacing any active session or journal. */
export function historyRestoreSnapshot(note: Note, detail: HistoryDetail): { draft: NoteDraft; restore: HistoryRestore } {
  if (detail.noteId !== note.id || detail.issue || detail.content?.format !== 'markdown' ||
    encodeNoteContent(decodeNoteContent(detail.raw)) !== encodeNoteContent(detail.content)) {
    throw new RepositoryError('invalid', '历史快照与原始版本不一致，当前草稿与编辑会话已保留。');
  }
  return {
    draft: prepareNote({ title: detail.title, content: detail.content, ...(note.projectId !== undefined ? { projectId: note.projectId } : {}) }).draft,
    restore: { versionId: detail.id, revision: detail.revision, createdAt: note.createdAt, projectId: note.projectId ?? null, raw: detail.raw },
  };
}
