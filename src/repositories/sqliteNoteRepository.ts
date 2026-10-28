import { z } from 'zod';
import { SqlOperationRepository } from '../application/operationRepository';
import type { OperationRecord } from '../application/operationRepository';
import { requests } from '../application/contracts';
import { RepositoryError, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import { decodeNoteContent, markdownContent } from '../domain/noteContent';
import type { DraftRecord, SaveIntent } from '../domain/draftRecovery';
import { prepareNote } from '../services/prepareNote';
import { historyHashes } from '../services/historyHash';
import type { HistoryRestore } from '../domain/noteHistory';
import type { ImportTarget } from '../services/markdownImport';
import type { NoteRepository } from './noteRepository';
import { documentCopySchema, type DocumentCopy, type DocumentOrigin } from '../domain/documentFiles';
import { folderNameSchema, type NoteCursor, type NoteFolder, type NoteListFilter, type NoteOrganization, type NotePage } from '../domain/organization';

export interface SqlClient {
  select<T>(sql: string, values?: unknown[]): Promise<T>;
  execute(sql: string, values?: unknown[]): Promise<{ rowsAffected: number }>;
}

const timestampSchema = z.string().refine(value => Number.isFinite(Date.parse(value)), 'Invalid timestamp');
const summarySchema = z.object({
  id: z.string().uuid(), project_id: z.string().uuid().nullable().optional(), title: z.string().max(200), excerpt: z.string(),
  created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable(),
  revision: z.number().int().positive(),
});
const rowSchema = summarySchema.extend({ content_json: z.string(), plain_text: z.string() });
const columns = 'id, project_id, title, substr(plain_text, 1, 100) AS excerpt, created_at, updated_at, deleted_at, revision';

function summary(row: z.infer<typeof summarySchema>): NoteSummary {
  return { id: row.id, ...(row.project_id !== undefined ? { projectId: row.project_id } : {}), title: row.title, excerpt: row.excerpt, createdAt: row.created_at,
    updatedAt: row.updated_at, deletedAt: row.deleted_at, revision: row.revision };
}

export class SqliteNoteRepository implements NoteRepository {
  readonly operations: SqlOperationRepository;
  constructor(private readonly db: SqlClient) { this.operations = new SqlOperationRepository(db); }
  async inspectApplicationReceipt(record: OperationRecord) {
    const rows = await this.db.select<{ request_json: string; result_json: string | null }[]>('SELECT request_json,result_json FROM note_operations WHERE operation_id=$1', [record.operationId]);
    if (!rows[0]?.result_json) return null;
    const recovery = record.recovery;
    if (!recovery) return null;
    let expected: string;
    if (recovery.save) expected = JSON.stringify(this.saveRequest(recovery.save.id, recovery.save.draft, recovery.save.revision));
    else if (record.command === 'notes_create') {
      const a = requests.notes_create.parse(recovery.args), prepared = prepareNote({ title: a.title, content: markdownContent(a.source) });
      expected = JSON.stringify({ kind: 'create', id: a.operationId, projectId: a.projectId, title: a.title, content: prepared.contentJson, text: prepared.plainText });
    } else if (recovery.copy) {
      const c = recovery.copy, prepared = prepareNote(c.draft), raw = JSON.parse(rows[0].request_json);
      expected = JSON.stringify({ kind: 'workspace_copy', id: c.operationId, originId: c.originId, originCreatedAt: c.originCreatedAt,
        originRevision: c.originRevision, projectId: c.projectId, folderId: c.folderId, conversion: c.conversion,
        resources: z.array(z.uuid()).max(4096).parse(raw.resources), title: c.draft.title, content: prepared.contentJson, text: prepared.plainText });
    } else return null;
    if (rows[0].request_json !== expected) throw new RepositoryError('invalid', '原领域回执与固定任务不匹配');
    const note = this.decode(JSON.parse(rows[0].result_json));
    return { noteId: note.id, revision: note.revision };
  }
  async documentOrigin(id: string): Promise<DocumentOrigin | null> {
    const rows = await this.db.select<{ origin_id: string; title: string; conversion: number }[]>('SELECT c.origin_id,n.title,c.conversion FROM document_copies c JOIN notes n ON n.id=c.origin_id WHERE c.note_id=$1', [id]);
    return rows[0] ? { originId: rows[0].origin_id, title: rows[0].title, conversion: rows[0].conversion === 1 } : null;
  }
  async stageCopy(request: DocumentCopy): Promise<void> {
    const raw = JSON.stringify(documentCopySchema.parse(request));
    await this.db.execute('INSERT INTO document_copy_intents(operation_id,request_json) VALUES($1,$2) ON CONFLICT(operation_id) DO NOTHING', [request.operationId, raw]);
    const rows = await this.db.select<{ request_json: string }[]>('SELECT request_json FROM document_copy_intents WHERE operation_id=$1', [request.operationId]);
    if (rows[0]?.request_json !== raw) throw new RepositoryError('invalid', '副本重试意图与原请求不同。');
  }
  async pendingCopy(): Promise<DocumentCopy | null> {
    const rows = await this.db.select<{ request_json: string }[]>('SELECT request_json FROM document_copy_intents ORDER BY rowid LIMIT 1');
    if (!rows[0]) return null;
    return documentCopySchema.parse(JSON.parse(rows[0].request_json));
  }
  async resolveCopy(request: DocumentCopy): Promise<void> {
    await this.db.execute('DELETE FROM document_copy_intents WHERE operation_id=$1 AND request_json=$2', [request.operationId, JSON.stringify(documentCopySchema.parse(request))]);
  }

  async copyDocument(request: DocumentCopy, resources: string[]): Promise<Note> {
    z.array(z.string().uuid()).max(4096).parse(resources);
    z.object({ operationId: z.string().uuid(), originId: z.string().uuid(), originCreatedAt: timestampSchema,
      originRevision: z.number().int().positive(), projectId: z.string().uuid().nullable(), folderId: z.string().uuid().nullable(), conversion: z.boolean() }).parse(request);
    if ((request.draft.projectId ?? null) !== request.projectId) throw new RepositoryError('invalid', '副本必须保存在原项目中。');
    const prepared = prepareNote(request.draft);
    return this.mutate(request.operationId, { kind: 'workspace_copy', id: request.operationId, originId: request.originId,
      originCreatedAt: request.originCreatedAt, originRevision: request.originRevision, projectId: request.projectId,
      folderId: request.folderId, conversion: request.conversion, resources: [...new Set(resources)].sort(),
      title: request.draft.title, content: prepared.contentJson, text: prepared.plainText });
  }
  async recordRecent(id: string): Promise<void> {
    await this.db.execute("INSERT INTO document_recent(note_id,opened_at) VALUES($1,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(note_id) DO UPDATE SET opened_at=excluded.opened_at", [id]);
  }
  async recent(projectId?: string | null): Promise<NoteSummary[]> {
    const rows = await this.db.select<unknown[]>(`SELECT n.id,n.project_id,n.title,'' AS excerpt,n.created_at,n.updated_at,n.deleted_at,n.revision FROM document_recent r JOIN notes n ON n.id=r.note_id WHERE n.deleted_at IS NULL AND ($1=0 OR n.project_id IS $2) ORDER BY r.opened_at DESC,r.note_id LIMIT 10`, [projectId === undefined ? 0 : 1, projectId ?? null]);
    return rows.flatMap(row => { const parsed = summarySchema.safeParse(row); return parsed.success ? [summary(parsed.data)] : []; });
  }
  async clearRecent(projectId?: string | null): Promise<void> {
    await this.db.execute('DELETE FROM document_recent WHERE note_id IN(SELECT id FROM notes WHERE $1=0 OR project_id IS $2)', [projectId === undefined ? 0 : 1, projectId ?? null]);
  }

  async list(query: string, view: NoteView, projectId?: string | null): Promise<NoteSummary[]> {
    return (await this.listPage({ query, view, ...(projectId !== undefined ? { projectId } : {}) })).items;
  }

  async listPage(filter: NoteListFilter, cursor: NoteCursor | null = null, limit = 30): Promise<NotePage> {
    z.number().int().min(1).max(100).parse(limit);
    if (cursor) z.object({ updatedAt: z.string(), id: z.string() }).parse(cursor);
    // Literal substring: ASCII case-insensitive; Chinese/emoji/LIKE metacharacters stay literal.
    // Only surrounding query whitespace is ignored. No full content is transferred or parsed here.
    const rows = await this.db.select<Record<string, unknown>[]>(
      `SELECT n.id,n.project_id,n.title,substr(n.plain_text,1,100) AS excerpt,
        n.created_at,n.updated_at,n.deleted_at,n.revision,o.folder_id,(SELECT name FROM folders WHERE id=o.folder_id) AS folder_name,coalesce(o.favorite,0) AS favorite,
        CASE WHEN json_valid(n.content_json) THEN CASE
          WHEN json_extract(n.content_json,'$.type')='doc' AND json_type(n.content_json,'$.content')='array' THEN 'tiptap'
          WHEN json_extract(n.content_json,'$.schemaVersion')=1 THEN CASE
            WHEN json_extract(n.content_json,'$.format')='markdown' AND json_type(n.content_json,'$.source')='text'
              AND json_extract(n.content_json,'$.textFormat.encoding')='utf-8'
              AND json_type(n.content_json,'$.textFormat.bom') IN ('true','false')
              AND json_extract(n.content_json,'$.textFormat.eol') IN ('lf','crlf') THEN 'markdown'
            WHEN json_extract(n.content_json,'$.format')='tiptap' AND json_extract(n.content_json,'$.document.type')='doc'
              AND json_type(n.content_json,'$.document.content')='array' THEN 'tiptap'
            ELSE 'unknown' END ELSE 'unknown' END ELSE 'unknown' END AS format
       FROM notes n LEFT JOIN note_organization o ON o.note_id=n.id
       WHERE n.deleted_at IS ${filter.view === 'trash' ? 'NOT ' : ''}NULL
       AND ($1='' OR instr(lower(n.title),lower($1))>0 OR instr(lower(n.plain_text),lower($1))>0)
       AND ($2=0 OR n.project_id IS $3) AND ($4=0 OR o.folder_id IS $5)
       AND ($6=0 OR o.favorite=1)
       AND ($7=0 OR n.updated_at < $8 OR (n.updated_at=$8 AND n.id>$9))
       ORDER BY n.updated_at DESC,n.id ASC LIMIT $10`,
      [filter.query.trim(), filter.projectId === undefined ? 0 : 1, filter.projectId ?? null,
        filter.folderId === undefined ? 0 : 1, filter.folderId ?? null, filter.favoritesOnly ? 1 : 0,
        cursor ? 1 : 0, cursor?.updatedAt ?? '', cursor?.id ?? '', limit + 1],
    );
    const selected = rows.slice(0, limit);
    const items = selected.map((row): NoteSummary => {
      const parsed = summarySchema.safeParse(row);
      const organization = z.object({ folder_id: z.string().uuid().nullable(), favorite: z.union([z.literal(0), z.literal(1)]) }).safeParse(row);
      const format = row.format === 'markdown' || row.format === 'tiptap' ? row.format : 'unknown';
      if (!parsed.success || !organization.success) return {
        id: String(row.id), title: typeof row.title === 'string' ? row.title.slice(0, 200) : '无法读取的记录', excerpt: '',
        createdAt: '', updatedAt: '', deletedAt: filter.view === 'trash' ? 'unknown' : null, revision: 0,
        format: 'unknown' as const, issue: '字段校验失败；原始记录已保留。',
      };
      return { ...summary(parsed.data), folderId: organization.data.folder_id, folderName: typeof row.folder_name === 'string' ? row.folder_name : null, favorite: organization.data.favorite === 1, format,
        ...(format === 'unknown' ? { issue: '正文损坏或格式/版本不受支持；原始记录已保留。' } : {}) };
    });
    const last = selected.at(-1);
    return { items, nextCursor: rows.length > limit && last ? { updatedAt: String(last.updated_at), id: String(last.id) } : null };
  }

  async listFolders(projectId: string | null): Promise<NoteFolder[]> {
    const rows = await this.db.select<unknown[]>(
      'SELECT id,project_id,parent_id,name FROM folders WHERE project_id IS $1 AND deleted_at IS NULL ORDER BY name COLLATE NOCASE,id', [projectId]);
    return rows.map(row => {
      const value = z.object({ id: z.string().uuid(), project_id: z.string().uuid().nullable(), parent_id: z.string().nullable(), name: z.string() }).parse(row);
      return { id: value.id, projectId: value.project_id, parentId: value.parent_id, name: value.name };
    });
  }

  private folderName(name: string): string {
    const parsed = folderNameSchema.safeParse(name);
    if (!parsed.success) throw new RepositoryError('invalid', '文件夹名称须为 1—200 个字符，不能包含控制字符。');
    return parsed.data;
  }

  private async organizationWrite(sql: string, values: unknown[]): Promise<void> {
    try { await this.db.execute(sql, values); }
    catch (error) {
      const reason = String(error);
      const message = reason.includes('folder_duplicate_name') ? '同级文件夹名称已存在。'
        : reason.includes('folder_has_children_or_assets') ? '文件夹包含子文件夹或素材，请先在原功能中整理；文档未删除。'
        : reason.includes('note_folder_scope') ? '文件夹不可用或不属于该文档的项目，请刷新后重试。'
        : '整理操作失败，请检查本地数据库后重试；正文和草稿未改动。';
      throw new RepositoryError('storage', message);
    }
  }

  async createFolder(projectId: string | null, name: string, id = crypto.randomUUID()): Promise<void> {
    z.string().uuid().parse(id);
    await this.organizationWrite('INSERT INTO folders(id,project_id,name) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING', [id, projectId, this.folderName(name)]);
  }
  async renameFolder(id: string, projectId: string | null, name: string): Promise<void> {
    await this.requireFolder(id, projectId);
    await this.organizationWrite("UPDATE folders SET name=$1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=$2 AND project_id IS $3 AND deleted_at IS NULL", [this.folderName(name), id, projectId]);
  }
  private async requireFolder(id: string, projectId: string | null): Promise<void> {
    const rows = await this.db.select<unknown[]>('SELECT id FROM folders WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL', [id, projectId]);
    if (!rows.length) throw new RepositoryError('invalid', '文件夹已不可用，请刷新后重试。');
  }
  async deleteFolder(id: string, projectId: string | null): Promise<void> {
    // A single statement + trigger atomically detaches live AND trash notes; never updates notes.
    await this.organizationWrite("UPDATE folders SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=$1 AND project_id IS $2 AND deleted_at IS NULL", [id, projectId]);
  }
  async getOrganization(id: string): Promise<NoteOrganization> {
    const rows = await this.db.select<unknown[]>('SELECT o.folder_id,coalesce(o.favorite,0) AS favorite FROM notes n LEFT JOIN note_organization o ON n.id=o.note_id WHERE n.id=$1', [id]);
    const value = z.object({ folder_id: z.string().uuid().nullable(), favorite: z.union([z.literal(0), z.literal(1)]) }).parse(rows[0]);
    return { folderId: value.folder_id, favorite: value.favorite === 1 };
  }
  async organize(id: string, patch: Partial<NoteOrganization>): Promise<void> {
    z.object({ folderId: z.string().uuid().nullable().optional(), favorite: z.boolean().optional() }).strict().parse(patch);
    if (!Object.keys(patch).length) return;
    await this.organizationWrite(`INSERT INTO note_organization(note_id,folder_id,favorite)
      VALUES($1,$2,$3) ON CONFLICT(note_id) DO UPDATE SET
      folder_id=CASE WHEN $4=1 THEN excluded.folder_id ELSE note_organization.folder_id END,
      favorite=CASE WHEN $5=1 THEN excluded.favorite ELSE note_organization.favorite END`,
    [id, patch.folderId ?? null, patch.favorite ? 1 : 0, patch.folderId !== undefined ? 1 : 0, patch.favorite !== undefined ? 1 : 0]);
  }

  async get(id: string): Promise<Note> {
    const rows = await this.db.select<unknown[]>(`SELECT ${columns}, content_json, plain_text FROM notes WHERE id = $1`, [id]);
    return this.decode(rows[0]);
  }

  async find(id: string): Promise<Note | null> {
    const rows = await this.db.select<unknown[]>(`SELECT ${columns}, content_json, plain_text FROM notes WHERE id=$1`, [id]);
    return rows.length ? this.decode(rows[0]) : null;
  }

  private saveRequest(id: string, draft: NoteDraft, expectedRevision: number, historyRestore?: HistoryRestore) {
    const prepared = prepareNote(draft);
    return { kind: 'save', id, revision: expectedRevision, title: draft.title, content: prepared.contentJson, text: prepared.plainText, ...(historyRestore ? { historyRestore } : {}) };
  }

  async inspectSave(request: SaveIntent): Promise<Note | null> {
    return this.receipt(request.operationId, JSON.stringify(this.saveRequest(request.id, request.draft, request.revision, request.historyRestore)));
  }

  async createRecoveryCopy(record: DraftRecord, resources: string[]): Promise<Note> {
    z.array(z.string().uuid()).max(4096).parse(resources);
    const title = record.draft.title.slice(0, 190).replace(/[\uD800-\uDBFF]$/, '') + '（恢复副本）';
    const prepared = prepareNote({ title, content: markdownContent() });
    return this.mutate(record.sessionId, { kind: 'recovery_copy', id: record.sessionId, originId: record.noteId,
      originCreatedAt: record.createdAt, projectId: record.projectId, resources: [...new Set(resources)].sort(),
      title: prepared.draft.title, content: prepared.contentJson, text: prepared.plainText });
  }

  private decode(row: unknown): Note {
    const parsed = rowSchema.safeParse(row);
    if (!parsed.success) throw new RepositoryError('storage', '笔记不存在或数据格式异常，未覆盖原始记录。');
    return { ...summary(parsed.data), content: decodeNoteContent(parsed.data.content_json), plainText: parsed.data.plain_text };
  }

  private importRequest(draft: NoteDraft, operationId: string, target: ImportTarget) {
    z.object({ projectId: z.string().uuid().nullable(), folderId: z.string().uuid().nullable() }).strict().parse(target);
    if ((draft.projectId ?? null) !== target.projectId || draft.content.format !== 'markdown') throw new RepositoryError('invalid', '导入目标与正文请求不一致。');
    const prepared = prepareNote(draft);
    return { kind: 'import', id: operationId, projectId: target.projectId, folderId: target.folderId, title: draft.title, content: prepared.contentJson, text: prepared.plainText };
  }

  async inspectImport(draft: NoteDraft, operationId: string, target: ImportTarget): Promise<Note | null> {
    z.string().uuid().parse(operationId);
    return this.receipt(operationId, JSON.stringify(this.importRequest(draft, operationId, target)));
  }

  async create(draft: NoteDraft, operationId: string = crypto.randomUUID(), importTarget?: ImportTarget): Promise<Note> {
    if (importTarget) return this.mutate(operationId, this.importRequest(draft, operationId, importTarget));
    const prepared = prepareNote(draft);
    return this.mutate(operationId, { kind: 'create', id: operationId, projectId: draft.projectId ?? null, title: draft.title, content: prepared.contentJson, text: prepared.plainText });
  }

  async save(id: string, draft: NoteDraft, expectedRevision: number, operationId = crypto.randomUUID(), historyRestore?: HistoryRestore): Promise<Note> {
    return this.mutate(operationId, this.saveRequest(id, draft, expectedRevision, historyRestore));
  }

  async setDeleted(id: string, deleted: boolean, expectedRevision: number, operationId = crypto.randomUUID()): Promise<Note> {
    return this.mutate(operationId, { kind: 'delete', id, revision: expectedRevision, deleted });
  }

  private async mutate(operationId: string, request: Record<string, unknown>): Promise<Note> {
    z.string().uuid().parse(operationId);
    const json = JSON.stringify(request);
    const hashes = typeof request.content === 'string' && typeof request.title === 'string' ? historyHashes(request.title, request.content) : null;
    try {
      await this.db.execute(
        'INSERT INTO note_commit_envelopes(operation_id,request_json,content_hash,snapshot_hash) VALUES($1,$2,$3,$4)',
        [operationId, json, hashes?.contentHash ?? null, hashes?.snapshotHash ?? null],
      );
    } catch (error) {
      if (String(error).includes('note_operation_expired')) throw new RepositoryError('invalid', '该操作的精确收据已过期；旧操作 ID 永久禁止再次执行，不能更换请求重试。');
      if (String(error).includes('note_request_mismatch')) throw new RepositoryError('invalid', '重试操作与原请求不一致，未写入数据。');
      if (String(error).includes('import_target_unavailable')) throw new RepositoryError('invalid', '导入目标项目或文件夹已失效，未改投其他位置。');
      if (String(error).includes('note_revision_conflict')) {
        throw new RepositoryError('conflict', '文档已在其他位置更新或移除，保存已停止。当前草稿仍保留，可创建工作区副本。');
      }
      throw error;
    }
    const note = await this.receipt(operationId, json);
    if (!note) throw new RepositoryError('storage', '操作收据尚未确认，请使用原请求重试。');
    return note;
  }

  private async receipt(operationId: string, json: string): Promise<Note | null> {
    const rows = await this.db.select<unknown[]>('SELECT request_json, result_json FROM note_operations WHERE operation_id=$1', [operationId]);
    if (!rows.length) {
      const expired = await this.db.select<unknown[]>('SELECT operation_id FROM note_operation_tombstones WHERE operation_id=$1', [operationId]);
      if (expired.length) throw new RepositoryError('invalid', '该操作精确结果已过期，旧 ID 禁止重新执行；原意图已保留，请人工核对。');
      return null;
    }
    const receipt = z.object({ request_json: z.string(), result_json: z.string() }).parse(rows[0]);
    if (receipt.request_json !== json) throw new RepositoryError('invalid', '重试操作与原请求不一致，未写入数据。');
    return this.decode(JSON.parse(receipt.result_json) as unknown);
  }
}
