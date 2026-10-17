import { z } from 'zod';
import type { Asset, AssetAttachment, NoteVersion, ProcessingStatus } from '../domain/library';
import { decodeNoteContent } from '../domain/noteContent';
import type { SqlClient } from './sqliteNoteRepository';
import type { AssetImportRepository } from '../services/assetImporter';
import { preparedResourceSchema, type ResourceBackend, type ResourceReceipt, type ResourceRequest } from '../domain/documentResources';

const assetRow = z.object({ id: z.string().uuid(), original_file_name: z.string(), source: z.string(), imported_at: z.string(), sha256: z.string(), mime_type: z.string(), kind: z.enum(['markdown','text','pdf','image','audio','url','attachment']), processing_status: z.enum(['unprocessed','processing','extracted','needs_review','failed','ignored']), processing_error: z.string().nullable(), project_id: z.string().nullable(), domain: z.string().nullable(), ai_analysis_status: z.enum(['not_started','queued','processing','completed','failed','skipped']), folder_id: z.string().nullable(), favorite: z.union([z.boolean(), z.number()]), note_id: z.string().nullable(), size_bytes: z.number(), deleted_at: z.string().nullable() });
const mapAsset = (value: unknown): Asset => { const row = assetRow.parse(value); return { id: row.id, originalFileName: row.original_file_name, source: row.source, importedAt: row.imported_at, sha256: row.sha256, mimeType: row.mime_type, kind: row.kind, processingStatus: row.processing_status, processingError: row.processing_error, projectId: row.project_id, domain: row.domain, aiAnalysisStatus: row.ai_analysis_status, folderId: row.folder_id, favorite: !!row.favorite, noteId: row.note_id, sizeBytes: row.size_bytes, deletedAt: row.deleted_at }; };
export class LibraryRepository implements AssetImportRepository, ResourceBackend {
  constructor(private readonly db: SqlClient) {}
  async inspectResource(request: ResourceRequest): Promise<ResourceReceipt | null> {
    const rows = await this.db.select<Record<string, unknown>[]>('SELECT * FROM document_resource_operations WHERE id=$1', [request.id]);
    const row = rows[0]; if (!row) return null;
    const file = request.file;
    if (row.note_id !== request.noteId || row.project_id !== request.projectId || row.storage_id !== file.storageId || row.name !== file.name || row.sha256 !== file.sha256 || row.mime !== file.mime || row.kind !== file.kind || row.size !== file.size) throw new Error('资源重试请求与原收据不符；已停止。');
    return { id: request.id, noteId: request.noteId, assetId: z.string().uuid().parse(row.asset_id), name: file.name, image: file.kind === 'image' };
  }
  async commitResource(request: ResourceRequest): Promise<ResourceReceipt> {
    z.string().uuid().parse(request.id); z.string().uuid().parse(request.noteId); z.string().uuid().nullable().parse(request.projectId);
    const file = preparedResourceSchema.parse(request.file);
    if (file.source !== `mosaicmind-asset://${file.storageId}` || file.storageId !== request.id) throw new Error('资源记录与存储身份不符。');
    const previous = await this.inspectResource(request); if (previous) return previous;
    await this.db.execute('INSERT INTO document_resource_operations(id,note_id,project_id,storage_id,name,sha256,mime,kind,size) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING', [request.id, request.noteId, request.projectId, file.storageId, file.name, file.sha256, file.mime, file.kind, file.size]);
    const receipt = await this.inspectResource(request); if (!receipt) throw new Error('资源结果未确认。'); return receipt;
  }
  async findByHash(hash: string): Promise<Asset | null> { const rows = await this.db.select<unknown[]>('SELECT * FROM asset_records WHERE sha256=$1 AND deleted_at IS NULL', [hash]); return rows[0] ? mapAsset(rows[0]) : null; }
  async create(asset: Omit<Asset, 'id'|'importedAt'|'processingStatus'|'processingError'|'aiAnalysisStatus'|'folderId'|'favorite'|'noteId'|'deletedAt'>): Promise<Asset> {
    const id = crypto.randomUUID();
    await this.db.execute('INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,size_bytes,project_id,domain) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, asset.originalFileName, asset.source, asset.sha256, asset.mimeType, asset.kind, asset.sizeBytes, asset.projectId, asset.domain]);
    await this.db.execute('INSERT INTO inbox_items(id,asset_id) VALUES($1,$2)', [crypto.randomUUID(), id]);
    return (await this.listAssets('inbox')).find(item => item.id === id)!;
  }
  async updateStatus(id: string, status: ProcessingStatus, error: string | null = null): Promise<void> { await this.db.execute('UPDATE asset_records SET processing_status=$1,processing_error=$2 WHERE id=$3 AND deleted_at IS NULL', [status, error, id]); }
  async listAssets(scope: 'inbox'|'all' = 'inbox', projectId?: string | null): Promise<Asset[]> {
    const projectFilter = projectId === undefined ? '' : ' AND a.project_id IS $1';
    const values = projectId === undefined ? [] : [projectId];
    const rows = await this.db.select<unknown[]>(scope === 'inbox'
      ? `SELECT a.* FROM asset_records a JOIN inbox_items i ON i.asset_id=a.id WHERE a.deleted_at IS NULL AND i.dismissed_at IS NULL${projectFilter} ORDER BY i.received_at DESC`
      : `SELECT a.* FROM asset_records a WHERE a.deleted_at IS NULL${projectFilter} ORDER BY a.imported_at DESC`, values);
    return rows.map(mapAsset);
  }
  async dismissInbox(ids: string[]): Promise<void> { for (const id of ids) await this.db.execute("UPDATE inbox_items SET dismissed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE asset_id=$1 AND dismissed_at IS NULL", [id]); }
  async attach(assetId: string, noteId: string): Promise<AssetAttachment> {
    const id = crypto.randomUUID(); await this.db.execute('INSERT INTO asset_attachments(id,asset_id,note_id) VALUES($1,$2,$3) ON CONFLICT(asset_id,note_id) DO NOTHING', [id, assetId, noteId]);
    const rows = await this.db.select<unknown[]>("SELECT id,asset_id,note_id,created_at FROM asset_attachments WHERE asset_id=$1 AND note_id=$2", [assetId, noteId]);
    const row = z.object({ id: z.string().uuid(), asset_id: z.string().uuid(), note_id: z.string().uuid(), created_at: z.string() }).parse(rows[0]); return { id: row.id, assetId: row.asset_id, noteId: row.note_id, createdAt: row.created_at };
  }
  async listAttachments(noteId: string): Promise<Asset[]> { const rows = await this.db.select<unknown[]>("SELECT a.* FROM asset_records a JOIN asset_attachments x ON x.asset_id=a.id WHERE x.note_id=$1 AND a.deleted_at IS NULL ORDER BY x.created_at", [noteId]); return rows.map(mapAsset); }
  async versions(noteId: string): Promise<NoteVersion[]> {
    const rows = await this.db.select<unknown[]>("SELECT id,note_id,revision,title,content_json,plain_text,created_at FROM note_versions WHERE note_id=$1 ORDER BY revision DESC", [noteId]);
    return rows.map(value => { const row = z.object({ id: z.string().min(1).max(64), note_id: z.string().uuid(), revision: z.number().int(), title: z.string(), content_json: z.string(), plain_text: z.string(), created_at: z.string() }).parse(value); return { id: row.id, noteId: row.note_id, revision: row.revision, title: row.title, content: decodeNoteContent(row.content_json), plainText: row.plain_text, createdAt: row.created_at }; });
  }
  async bulkFavorite(ids: string[], favorite: boolean): Promise<void> { for (const id of ids) await this.db.execute('UPDATE asset_records SET favorite=$1 WHERE id=$2 AND deleted_at IS NULL', [favorite ? 1 : 0, id]); }
  async bulkDelete(ids: string[]): Promise<void> { for (const id of ids) await this.db.execute("UPDATE asset_records SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=$1 AND deleted_at IS NULL", [id]); }
}
