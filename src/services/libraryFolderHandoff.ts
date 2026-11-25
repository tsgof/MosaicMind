import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';

export const libraryEntrySchema = z.strictObject({ token: z.uuid(), rootId: z.uuid(), entryId: z.uuid() });
export type LibraryFolderEntry = z.infer<typeof libraryEntrySchema>;
export type LibraryFileAction = (entry: LibraryFolderEntry, kind: 'original' | 'copy', current: () => boolean) => Promise<void>;

const snapshot = z.strictObject({ name: z.string(), directory: z.string(), text: z.string() });
export const readLibraryCopy = async (entry: LibraryFolderEntry, operationId: string, projectId: string | null, folderId: string | null) =>
  snapshot.parse(await invoke('library_folder_preflight_copy', { entry, operationId, projectId, folderId }));
export const releaseLibraryReview = (token: string, operationId: string | null = null) =>
  invoke<void>('library_folder_release', { token, operationId });
export const commitLibraryCopy = (token: string, operationId: string, request: string) =>
  invoke<void>('library_folder_commit_copy', { token, operationId, request });
