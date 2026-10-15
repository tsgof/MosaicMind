import { z } from 'zod';
import { documentSchema, RepositoryError, type Note, type NoteDraft, type NoteSummary, type NoteView } from '../domain/notes';
import type { NoteRepository } from './noteRepository';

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

function encode(draft: NoteDraft): string {
  const parsed = documentSchema.safeParse(draft.document);
  if (!parsed.success || draft.title.length > 200) {
    throw new RepositoryError('invalid', '笔记格式无效或标题超过 200 个字符，未写入数据库。');
  }
  const json = JSON.stringify(parsed.data);
  if (json.length > 4_000_000) throw new RepositoryError('invalid', '单篇笔记内容超过当前 4 MB 限制，请拆分后保存。');
  return json;
}

export class SqliteNoteRepository implements NoteRepository {
  constructor(private readonly db: SqlClient) {}

  async list(query: string, view: NoteView, projectId?: string | null): Promise<NoteSummary[]> {
    // Literal substring search also works for unsegmented Chinese. No user input becomes SQL syntax.
    const rows = await this.db.select<unknown[]>(
      `SELECT ${columns} FROM notes WHERE deleted_at IS ${view === 'trash' ? 'NOT ' : ''}NULL
       AND ($1 = '' OR instr(lower(title), lower($2)) > 0 OR instr(lower(plain_text), lower($3)) > 0)
       AND ($4 = 0 OR project_id IS $5)
       ORDER BY updated_at DESC, id ASC`, [query.trim(), query.trim(), query.trim(), projectId === undefined ? 0 : 1, projectId ?? null],
    );
    return rows.map(row => summary(summarySchema.parse(row)));
  }

  async get(id: string): Promise<Note> {
    const rows = await this.db.select<unknown[]>(`SELECT ${columns}, content_json, plain_text FROM notes WHERE id = $1`, [id]);
    return this.decode(rows[0]);
  }

  private decode(row: unknown): Note {
    const parsed = rowSchema.safeParse(row);
    if (!parsed.success) throw new RepositoryError('storage', '笔记不存在或数据格式异常，未覆盖原始记录。');
    let document: unknown;
    try { document = JSON.parse(parsed.data.content_json) as unknown; }
    catch { throw new RepositoryError('storage', '笔记正文无法读取，原始记录已保留。'); }
    const content = documentSchema.safeParse(document);
    if (!content.success) throw new RepositoryError('storage', '笔记正文格式不受支持，原始记录已保留。');
    return { ...summary(parsed.data), document: content.data, plainText: parsed.data.plain_text };
  }

  async create(draft: NoteDraft, operationId = crypto.randomUUID()): Promise<Note> {
    return this.mutate(operationId, { kind: 'create', id: operationId, projectId: draft.projectId ?? null, title: draft.title, content: encode(draft), text: draft.plainText });
  }

  async save(id: string, draft: NoteDraft, expectedRevision: number, operationId = crypto.randomUUID()): Promise<Note> {
    return this.mutate(operationId, { kind: 'save', id, revision: expectedRevision, title: draft.title, content: encode(draft), text: draft.plainText });
  }

  async setDeleted(id: string, deleted: boolean, expectedRevision: number, operationId = crypto.randomUUID()): Promise<Note> {
    return this.mutate(operationId, { kind: 'delete', id, revision: expectedRevision, deleted });
  }

  private async mutate(operationId: string, request: Record<string, unknown>): Promise<Note> {
    z.string().uuid().parse(operationId);
    const json = JSON.stringify(request);
    try {
      await this.db.execute(
        'INSERT INTO note_operations(operation_id, request_json) VALUES ($1, $2) ON CONFLICT(operation_id) DO NOTHING',
        [operationId, json],
      );
    } catch (error) {
      if (String(error).includes('note_revision_conflict')) {
        throw new RepositoryError('conflict', '笔记已在别处修改或移除，保存已停止。当前编辑仍保留，可另存为新笔记。');
      }
      throw error;
    }
    const rows = await this.db.select<unknown[]>('SELECT request_json, result_json FROM note_operations WHERE operation_id=$1', [operationId]);
    const receipt = z.object({ request_json: z.string(), result_json: z.string() }).parse(rows[0]);
    if (receipt.request_json !== json) throw new RepositoryError('invalid', '重试操作与原请求不一致，未写入数据。');
    return this.decode(JSON.parse(receipt.result_json) as unknown);
  }
}
