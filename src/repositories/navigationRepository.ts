import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import { bookmarkSchema, type NavigationBookmark } from '../editor/quickNavigation';

export interface BookmarkMutation { operationId: string; principal: string; noteId: string; projectId: string | null; expectedRevision: number; intent: string; expectedVersion: number; bookmark: NavigationBookmark }
export interface NavigationRepository {
  list(noteId: string): Promise<NavigationBookmark[]>;
  mutate(request: BookmarkMutation): Promise<NavigationBookmark>;
  receipt(noteId: string, operationId: string, principal: string, intent: string): Promise<NavigationBookmark | null>;
  scope?(noteId: string): Promise<{ projectId: string | null; revision: number; deleted: boolean } | null>;
}
export class NativeNavigationRepository implements NavigationRepository {
  async scope(noteId: string) { return z.strictObject({ projectId: z.uuid().nullable(), revision: z.int().positive(), deleted: z.boolean() }).nullable().parse(await invoke('navigation_bookmark_scope', { noteId })); }
  async receipt(noteId: string, operationId: string, principal: string, intent: string) { return bookmarkSchema.nullable().parse(await invoke('navigation_bookmark_receipt', { noteId, operationId, principal, intent })); }
  async list(noteId: string) { return z.array(bookmarkSchema).parse(await invoke('navigation_bookmarks', { noteId })); }
  async mutate(request: BookmarkMutation) { return bookmarkSchema.parse(await invoke('navigation_bookmark_mutate', { request: JSON.stringify(request) })); }
}
/** Synthetic browser/test backend; production always uses native transactions. */
export class MemoryNavigationRepository implements NavigationRepository {
  private records = new Map<string, NavigationBookmark>();
  private receipts = new Map<string, { request: string; bookmark: NavigationBookmark }>();
  async list(noteId: string) { return [...this.records.values()].filter(item => item.noteId === noteId && !item.deleted); }
  async receipt(noteId: string, operationId: string, principal: string, intent: string) {
    const prior = this.receipts.get(operationId);
    if (!prior) return null;
    const request = JSON.parse(prior.request) as BookmarkMutation;
    if (request.noteId !== noteId || request.principal !== principal || request.intent !== intent) throw Error('idempotency_conflict');
    return prior.bookmark;
  }
  async mutate(request: BookmarkMutation) {
    const raw = JSON.stringify(request), prior = this.receipts.get(request.operationId);
    if (prior) { if (prior.request !== raw) throw Error('idempotency_conflict'); return prior.bookmark; }
    const old = this.records.get(request.bookmark.id);
    if ((old?.version ?? 0) !== request.expectedVersion || old && old.noteId !== request.noteId) throw Error('conflict');
    const bookmark = bookmarkSchema.parse(request.bookmark);
    this.records.set(bookmark.id, bookmark); this.receipts.set(request.operationId, { request: raw, bookmark });
    return bookmark;
  }
}
