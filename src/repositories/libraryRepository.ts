import { markdownMediaMime } from '../domain/markdownMedia';
import { z } from 'zod';
import type { Asset, AssetAttachment, NoteVersion, ProcessingStatus } from '../domain/library';
import { decodeNoteContent } from '../domain/noteContent';
import { historyHashes } from '../services/historyHash';
import type { HistoryCursor, HistoryDetail, HistoryItem, HistoryPage, HistoryRange } from '../domain/noteHistory';
import type { SqlClient } from './sqliteNoteRepository';
import type { AssetImportRepository } from '../services/assetImporter';
import { preparedResourceSchema, type ResourceBackend, type ResourceReceipt, type ResourceRequest } from '../domain/documentResources';

const assetRow = z.object({ id: z.string().uuid(), original_file_name: z.string(), source: z.string(), imported_at: z.string(), sha256: z.string(), mime_type: z.string(), kind: z.enum(['markdown','text','pdf','image','audio','url','attachment']), processing_status: z.enum(['unprocessed','processing','extracted','needs_review','failed','ignored']), processing_error: z.string().nullable(), project_id: z.string().nullable(), domain: z.string().nullable(), ai_analysis_status: z.enum(['not_started','queued','processing','completed','failed','skipped']), folder_id: z.string().nullable(), favorite: z.union([z.boolean(), z.number()]), note_id: z.string().nullable(), size_bytes: z.number(), deleted_at: z.string().nullable() });
const mapAsset = (value: unknown): Asset => { const row = assetRow.parse(value); return { id: row.id, originalFileName: row.original_file_name, source: row.source, importedAt: row.imported_at, sha256: row.sha256, mimeType: row.mime_type, kind: row.kind, processingStatus: row.processing_status, processingError: row.processing_error, projectId: row.project_id, domain: row.domain, aiAnalysisStatus: row.ai_analysis_status, folderId: row.folder_id, favorite: !!row.favorite, noteId: row.note_id, sizeBytes: row.size_bytes, deletedAt: row.deleted_at }; };
export class LibraryRepository implements AssetImportRepository, ResourceBackend {
  constructor(private readonly db: SqlClient) {}
  private async historyRange(noteId: string): Promise<HistoryRange> {
    const [row] = await this.db.select<HistoryRange[]>(`SELECT s.epoch,s.removed,count(v.id) AS count,min(v.revision) AS oldest,max(v.revision) AS newest,
      coalesce(sum(length(CAST(v.content_json AS BLOB))+length(CAST(v.plain_text AS BLOB))+length(CAST(v.title AS BLOB))),0) AS bytes
      FROM note_history_state s LEFT JOIN note_versions v ON v.note_id=s.note_id WHERE s.note_id=$1 GROUP BY s.note_id`, [noteId]);
    return row ?? { epoch: 0, removed: 0, count: 0, oldest: null, newest: null, bytes: 0 };
  }
  private historyItem(row: Record<string, unknown>): HistoryItem {
    return { id: String(row.id), noteId: String(row.note_id), revision: Number(row.revision), title: String(row.title), createdAt: String(row.created_at),
      reason: String(row.reason), format: String(row.format), bytes: Number(row.bytes), contentHash: row.content_hash as string | null,
      snapshotHash: row.snapshot_hash as string | null, hashState: String(row.hash_state), protectedUntil: row.protected_until as string | null,
      restoredFrom: row.restored_from as string | null, group: String(row.created_at).slice(0, 13) };
  }
  async historyPage(noteId: string, cursor: HistoryCursor | null = null, limit = 20): Promise<HistoryPage> {
    z.string().uuid().parse(noteId); z.number().int().min(1).max(50).parse(limit);
    if (cursor) z.object({ noteId: z.string().uuid(), epoch: z.number().int().nonnegative(), before: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict().parse(cursor);
    const range = await this.historyRange(noteId);
    if (cursor && (cursor.noteId !== noteId || cursor.epoch !== range.epoch)) throw new Error('历史列表已失效：新增、外部修改或维护改变了集合，请刷新后重新翻页。');
    const rows = await this.db.select<Record<string, unknown>[]>(`SELECT id,note_id,revision,title,created_at,reason,content_hash,snapshot_hash,hash_state,protected_until,restored_from,
      length(CAST(content_json AS BLOB))+length(CAST(plain_text AS BLOB))+length(CAST(title AS BLOB)) AS bytes,
      CASE WHEN json_valid(content_json) THEN CASE WHEN json_extract(content_json,'$.type')='doc' THEN 'tiptap'
        WHEN json_extract(content_json,'$.schemaVersion')=1 THEN coalesce(json_extract(content_json,'$.format'),'unknown') ELSE 'unknown' END ELSE 'damaged' END AS format
      FROM note_versions WHERE note_id=$1 AND revision<$2 ORDER BY revision DESC LIMIT $3`, [noteId, cursor?.before ?? Number.MAX_SAFE_INTEGER, limit + 1]);
    if ((await this.historyRange(noteId)).epoch !== range.epoch) throw new Error('历史在查询期间已变化，请刷新。');
    const items = rows.slice(0, limit).map(row => this.historyItem(row));
    return { items, range, next: rows.length > limit ? { noteId, epoch: range.epoch, before: items.at(-1)!.revision } : null };
  }
  async historyDetail(noteId: string, versionId: string): Promise<HistoryDetail> {
    const [row] = await this.db.select<Record<string, unknown>[]>(`SELECT *,length(CAST(content_json AS BLOB))+length(CAST(plain_text AS BLOB))+length(CAST(title AS BLOB)) AS bytes,'' AS format
      FROM note_versions WHERE note_id=$1 AND id=$2`, [noteId, versionId]);
    if (!row) throw new Error('选定历史已被维护或删除；请刷新历史列表。');
    const raw = String(row.content_json), item = this.historyItem(row);
    try {
      const content = decodeNoteContent(raw), hashes = historyHashes(item.title, raw);
      if (item.hashState === 'verified-v1' && (item.contentHash !== hashes.contentHash || item.snapshotHash !== hashes.snapshotHash)) return { ...item, raw, content: null, issue: '历史哈希不匹配；保留原始记录，禁止预览和恢复。' };
      if (!['pending-v1', 'verified-v1'].includes(item.hashState)) return { ...item, raw, content: null, issue: '未知哈希协议；仅查看原始记录，禁止恢复。' };
      // Optimistic byte guard: backfill metadata only, no legacy body reserialization.
      if (item.hashState === 'pending-v1') await this.db.execute(`UPDATE note_versions SET content_hash=$1,snapshot_hash=$2,hash_state='verified-v1'
        WHERE note_id=$3 AND id=$4 AND content_json=$5 AND title=$6 AND hash_state='pending-v1'`, [hashes.contentHash, hashes.snapshotHash, noteId, versionId, raw, item.title]);
      return { ...item, ...hashes, hashState: 'verified-v1', format: content.format, raw, content, issue: null };
    } catch { return { ...item, raw, content: null, issue: '历史损坏、格式/版本未知或哈希回填暂不可用；仅显示原始 JSON，禁止恢复。' }; }
  }
  async inspectResource(request: ResourceRequest): Promise<ResourceReceipt | null> {
    const rows = await this.db.select<Record<string, unknown>[]>('SELECT * FROM document_resource_operations WHERE id=$1', [request.id]);
    const row = rows[0]; if (!row) return null;
    const file = request.file;
    if (row.note_id !== request.noteId || row.project_id !== request.projectId || row.storage_id !== file.storageId || row.name !== file.name || row.sha256 !== file.sha256 || row.mime !== file.mime || row.kind !== file.kind || row.size !== file.size) throw new Error('资源重试请求与原收据不符；已停止。');
    const mediaMime = file.kind === 'attachment' ? markdownMediaMime(file.mime) : undefined;
    return { id: request.id, noteId: request.noteId, assetId: z.string().uuid().parse(row.asset_id), name: file.name, image: file.kind === 'image', ...(mediaMime ? { mediaMime } : {}) };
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
    // Compatibility for old consumers/tests; production history UI uses metadata-only historyPage.
    const rows = await this.db.select<unknown[]>("SELECT id,note_id,revision,title,content_json,plain_text,created_at FROM note_versions WHERE note_id=$1 ORDER BY revision DESC LIMIT 50", [noteId]);
    return rows.map(value => { const row = z.object({ id: z.string().min(1).max(64), note_id: z.string().uuid(), revision: z.number().int(), title: z.string(), content_json: z.string(), plain_text: z.string(), created_at: z.string() }).parse(value); return { id: row.id, noteId: row.note_id, revision: row.revision, title: row.title, content: decodeNoteContent(row.content_json), plainText: row.plain_text, createdAt: row.created_at }; });
  }
  async bulkFavorite(ids: string[], favorite: boolean): Promise<void> { for (const id of ids) await this.db.execute('UPDATE asset_records SET favorite=$1 WHERE id=$2 AND deleted_at IS NULL', [favorite ? 1 : 0, id]); }
  async bulkDelete(ids: string[]): Promise<void> { for (const id of ids) await this.db.execute("UPDATE asset_records SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=$1 AND deleted_at IS NULL", [id]); }
}
