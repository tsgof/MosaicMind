import type { Note } from '../domain/notes';
import type { DocumentCopy } from '../domain/documentFiles';
import { contentPlainText } from '../services/prepareNote';
import type { DraftRecord, SaveIntent } from '../domain/draftRecovery';
import { defaultOrganization, type NoteCursor, type NoteFolder, type NoteListFilter, type NoteOrganization, type NotePage } from '../domain/organization';

// In-memory counterpart for UI/state tests; SQL constraints are tested with real migrations.
export abstract class MemoryOrganization {
  abstract readonly records: Map<string, Note>;
  readonly recentIds: string[] = [];
  readonly copyIntents = new Map<string, DocumentCopy>();
  async documentOrigin(id: string) { void id; return null; }
  async stageCopy(request: DocumentCopy) { this.copyIntents.set(request.operationId, structuredClone(request)); }
  async pendingCopy() { return structuredClone(this.copyIntents.values().next().value ?? null); }
  async resolveCopy(request: DocumentCopy) { this.copyIntents.delete(request.operationId); }
  async recordRecent(id: string) { this.recentIds.splice(0, this.recentIds.length, id, ...this.recentIds.filter(item => item !== id)); }
  async recent(projectId?: string | null) { return this.recentIds.flatMap(id => { const note = this.records.get(id); return note && !note.deletedAt && (projectId === undefined || (note.projectId ?? null) === projectId) ? [{ ...note, format: note.content.format }] : []; }).slice(0, 10); }
  async clearRecent(projectId?: string | null) { const keep = this.recentIds.filter(id => projectId !== undefined && (this.records.get(id)?.projectId ?? null) !== projectId); this.recentIds.splice(0, this.recentIds.length, ...keep); }
  async copyDocument(request: DocumentCopy, resources: string[]): Promise<Note> {
    if (resources.length) throw new Error('Resource backend required');
    const previous = this.records.get(request.operationId); if (previous) return structuredClone(previous);
    const origin = this.records.get(request.originId); if (!origin) throw new Error('Origin unavailable');
    const now = new Date().toISOString();
    const text = contentPlainText(request.draft.content);
    const note = { ...structuredClone(origin), ...structuredClone(request.draft), plainText: text, excerpt: text.slice(0,100), id: request.operationId, revision: 1, createdAt: now, updatedAt: now, deletedAt: null };
    this.records.set(note.id, note); this.organization.set(note.id, { folderId: request.folderId, favorite: false }); return structuredClone(note);
  }
  async find(id: string) { return structuredClone(this.records.get(id) ?? null); }
  async inspectSave(request: SaveIntent): Promise<Note | null> { void request; return null; }
  async createRecoveryCopy(record: DraftRecord, resources: string[]): Promise<Note> { void record; void resources; throw new Error('Recovery copy backend required'); }
  async inspectImport(_draft: unknown, operationId: string) { return this.records.get(operationId) ?? null; }
  readonly folders = new Map<string, NoteFolder>();
  readonly organization = new Map<string, NoteOrganization>();
  async listPage(filter: NoteListFilter, cursor: NoteCursor | null = null, limit = 30): Promise<NotePage> {
    const rows = [...this.records.values()].map(note => ({ ...note, ...this.organization.get(note.id) ?? defaultOrganization(), format: note.content.format }))
      .filter(note => (filter.view === 'trash' ? !!note.deletedAt : !note.deletedAt)
        && (filter.noteId === undefined || (filter.projectId !== undefined && note.id === filter.noteId))
        && (filter.projectId === undefined || (note.projectId ?? null) === filter.projectId)
        && (filter.folderId === undefined || note.folderId === filter.folderId)
        && (!filter.favoritesOnly || note.favorite)
        && `${note.title}\n${note.plainText}`.toLowerCase().includes(filter.query.trim().toLowerCase())
        && (!cursor || note.updatedAt < cursor.updatedAt || note.updatedAt === cursor.updatedAt && note.id > cursor.id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > limit && last ? { updatedAt: last.updatedAt, id: last.id } : null };
  }
  async listFolders(projectId: string | null) { return [...this.folders.values()].filter(folder => folder.projectId === projectId); }
  async createFolder(projectId: string | null, name: string, id = crypto.randomUUID()) { this.folders.set(id, { id, projectId, parentId: null, name }); }
  async renameFolder(id: string, _projectId: string | null, name: string) { const folder = this.folders.get(id)!; this.folders.set(id, { ...folder, name }); }
  async deleteFolder(id: string) {
    this.folders.delete(id);
    for (const [noteId, organization] of this.organization) if (organization.folderId === id) this.organization.set(noteId, { ...organization, folderId: null });
  }
  async getOrganization(id: string) { return { ...this.organization.get(id) ?? defaultOrganization() }; }
  async organize(id: string, patch: Partial<NoteOrganization>) { this.organization.set(id, { ...await this.getOrganization(id), ...patch }); }
}
