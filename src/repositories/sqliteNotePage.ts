import { z } from 'zod';
import type { NoteSummary } from '../domain/notes';
import type { NoteCursor, NoteListFilter, NotePage } from '../domain/organization';
import type { SqlClient } from './sqliteNoteRepository';

export const timestampSchema = z.string().refine(value => Number.isFinite(Date.parse(value)), 'Invalid timestamp');
export const summarySchema = z.object({
  id: z.string().uuid(), project_id: z.string().uuid().nullable().optional(), title: z.string().max(200), excerpt: z.string(),
  created_at: timestampSchema, updated_at: timestampSchema, deleted_at: timestampSchema.nullable(),
  revision: z.number().int().positive(),
});

export function summary(row: z.infer<typeof summarySchema>): NoteSummary {
  return { id: row.id, ...(row.project_id !== undefined ? { projectId: row.project_id } : {}), title: row.title, excerpt: row.excerpt, createdAt: row.created_at,
    updatedAt: row.updated_at, deletedAt: row.deleted_at, revision: row.revision };
}

export async function listNotePage(db: SqlClient, filter: NoteListFilter, cursor: NoteCursor | null, limit: number): Promise<NotePage> {
  z.number().int().min(1).max(100).parse(limit);
  if (cursor) z.object({ updatedAt: z.string(), id: z.string() }).parse(cursor);
  if (filter.noteId !== undefined) {
    z.string().uuid().parse(filter.noteId);
    if (filter.projectId === undefined) throw new Error('定位需要已解析的项目范围。');
  }
  // Literal substring: ASCII case-insensitive; Chinese/emoji/LIKE metacharacters stay literal.
  // Only surrounding query whitespace is ignored. No full content is transferred or parsed here.
  const rows = await db.select<Record<string, unknown>[]>(
    `SELECT n.id,n.project_id,n.title,substr(n.plain_text,1,100) AS excerpt,
      CASE WHEN $1<>'' THEN CASE
        WHEN instr(lower(n.title),lower($1))>0 THEN 'title'
        WHEN instr(lower(substr(n.plain_text,1,100)),lower($1))>0 THEN 'preview'
        ELSE 'body' END END AS search_match,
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
     ${filter.noteId === undefined ? '' : 'AND n.id=$10'}
     ORDER BY n.updated_at DESC,n.id ASC LIMIT ${filter.noteId === undefined ? '$10' : '$11'}`,
    [filter.query.trim(), filter.projectId === undefined ? 0 : 1, filter.projectId ?? null,
      filter.folderId === undefined ? 0 : 1, filter.folderId ?? null, filter.favoritesOnly ? 1 : 0,
      cursor ? 1 : 0, cursor?.updatedAt ?? '', cursor?.id ?? '',
      ...(filter.noteId === undefined ? [] : [filter.noteId]), limit + 1],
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
    const searchMatch: NoteSummary['searchMatch'] = row.search_match === 'title' ? { kind: 'title' }
      : row.search_match === 'preview' ? { kind: 'body', preview: parsed.data.excerpt }
      : row.search_match === 'body' ? { kind: 'body' } : undefined;
    return { ...summary(parsed.data), ...(searchMatch ? { searchMatch } : {}), folderId: organization.data.folder_id, folderName: typeof row.folder_name === 'string' ? row.folder_name : null, favorite: organization.data.favorite === 1, format,
      ...(format === 'unknown' ? { issue: '正文损坏或格式/版本不受支持；原始记录已保留。' } : {}) };
  });
  const last = selected.at(-1);
  return { items, nextCursor: rows.length > limit && last ? { updatedAt: String(last.updated_at), id: String(last.id) } : null };
}

