import { z } from 'zod';
import type { NoteSummary, NoteView } from './notes';

export interface NoteOrganization { folderId: string | null; favorite: boolean }
export interface NoteFolder { id: string; projectId: string | null; parentId: string | null; name: string }
export interface NoteCursor { updatedAt: string; id: string }
export interface NoteListFilter {
  query: string;
  view: NoteView;
  projectId?: string | null;
  folderId?: string | null; // undefined: all; null: unclassified
  favoritesOnly?: boolean;
  noteId?: string; // exact lookup, requires a resolved project scope
}
export interface NotePage { items: NoteSummary[]; nextCursor: NoteCursor | null }
export const folderNameSchema = z.string().trim().min(1).max(200).refine(value => Array.from(value).every(char => char.codePointAt(0)! >= 32 && char !== '\u007f'));
export const defaultOrganization = (): NoteOrganization => ({ folderId: null, favorite: false });
