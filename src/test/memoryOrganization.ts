import type { Note } from '../domain/notes';
import type { DraftRecord, SaveIntent } from '../domain/draftRecovery';
import { defaultOrganization, type NoteCursor, type NoteFolder, type NoteListFilter, type NoteOrganization, type NotePage } from '../domain/organization';

// In-memory counterpart for UI/state tests; SQL constraints are tested with real migrations.
export abstract class MemoryOrganization {
  abstract readonly records: Map<string, Note>;
  async find(id: string) { return structuredClone(this.records.get(id) ?? null); }
  async inspectSave(request: SaveIntent): Promise<Note | null> { void request; return null; }
  async createRecoveryCopy(record: DraftRecord, resources: string[]): Promise<Note> { void record; void resources; throw new Error('Recovery copy backend required'); }
  async inspectImport(_draft: unknown, operationId: string) { return this.records.get(operationId) ?? null; }
  readonly folders = new Map<string, NoteFolder>();
  readonly organization = new Map<string, NoteOrganization>();
  async listPage(filter: NoteListFilter, cursor: NoteCursor | null = null, limit = 30): Promise<NotePage> {
    const rows = [...this.records.values()].map(note => ({ ...note, ...this.organization.get(note.id) ?? defaultOrganization(), format: note.content.format }))
      .filter(note => (filter.view === 'trash' ? !!note.deletedAt : !note.deletedAt)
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
