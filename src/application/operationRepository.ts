import { z } from 'zod';
import { packResult, unpackResult } from './operationPacking';
import type { SqlClient } from '../repositories/sqliteNoteRepository';
import { id, project, resultSchema, objectRefSchema, capacitySchema, type ApplicationResult } from './contracts';
import { saveIntentSchema } from '../domain/draftRecovery';
import { documentCopySchema } from '../domain/documentFiles';

export const recoverySchema = z.strictObject({
  command: z.enum(['notes_create', 'notes_patch', 'notes_save', 'notes_markdown_copy', 'mindmaps_create', 'mindmaps_edit', 'mindmaps_save', 'documents_export_source']),
  // Fixed application request, used only for explicit original-task retry, never for audit.
  args: z.unknown(), save: saveIntentSchema.optional(), copy: documentCopySchema.optional(),
  expires: z.number().optional(), generation: z.string().optional(), snapshotHash: z.string().optional(),
  exportSnapshot: z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('note'), title: z.string(), source: z.string(), bom: z.boolean(), eol: z.enum(['lf', 'crlf']) }), z.strictObject({ kind: z.literal('mindmap'), document: z.unknown() })]).optional(),
  exportStarted: z.boolean().optional(),
  mapIntent: z.strictObject({ request: z.string().max(9000000), requestHash: z.string().length(64), value: z.unknown() }).optional(),
  originCreatedAt: z.string().optional(),
  originSnapshotHash: z.string().length(64).optional(),
});
export const operationRecordSchema = z.strictObject({
  operationId: id, principalId: z.string().min(1).max(128), projectId: project, noteId: id.nullable(),
  object: objectRefSchema.optional(),
  correlationId: id.optional(),
  command: z.enum(['notes_create', 'notes_patch', 'notes_save', 'notes_markdown_copy', 'mindmaps_create', 'mindmaps_edit', 'mindmaps_save', 'documents_export_source']),
  fingerprint: z.string().length(64), result: resultSchema.nullable(),
  phase: z.enum(['queued', 'running', 'awaiting_user', 'settled']),
  recovery: recoverySchema.nullable(),
});
export type OperationRecord = Omit<z.infer<typeof operationRecordSchema>, 'result'> & { result: ApplicationResult | null };
export interface PrincipalProfile { principalId: string; label: string; createdAt: string | null; lastUsedAt: string | null }
export type OperationCapacity = z.infer<typeof capacitySchema>;
export interface OperationRepository {
  profiles(): Promise<PrincipalProfile[]>;
  profile(principalId: string): Promise<PrincipalProfile | null>;
  rememberPrincipal(principalId: string, label: string): Promise<void>;
  capacity(): Promise<OperationCapacity>;
  maintain(principalId: string, projectId: string | null): Promise<number>;
  get(operationId: string): Promise<OperationRecord | null>;
  claim(record: OperationRecord): Promise<OperationRecord>;
  put(record: OperationRecord): Promise<void>;
  list(principalId: string, projectId: string | null, after: string | null, objects?: readonly string[] | 'all', maps?: { objects: readonly string[] | 'all'; actions: readonly string[] }, noteActions?: readonly string[]): Promise<OperationRecord[]>;
  principals(): Promise<string[]>;
}

/** Same application DB/SQL transaction boundary. The bridge never receives this port. */
export class SqlOperationRepository implements OperationRepository {
  constructor(private readonly db: SqlClient) {}
  private async decode(row: { metadata: string; recovery: string | null; result_pack?: string | null }) {
    const metadata = z.record(z.string(), z.unknown()).parse(JSON.parse(row.metadata));
    const compact = z.object({ state: z.string(), noteId: id.nullable() }).safeParse(metadata.result);
    const result = row.result_pack ? resultSchema.parse(JSON.parse(await unpackResult(row.result_pack))) : undefined;
    if (result && (!compact.success || compact.data.state !== result.state || compact.data.noteId !== result.noteId || result.operationId !== metadata.operationId || metadata.correlationId && metadata.correlationId !== result.correlationId)) throw Error('operation_result_identity');
    return operationRecordSchema.parse({ ...metadata, ...(result ? { result } : {}), recovery: row.recovery ? JSON.parse(row.recovery) : null });
  }
  async get(operationId: string) {
    const rows = await this.db.select<{ metadata: string; recovery: string | null; result_pack: string | null }[]>('SELECT metadata,recovery,result_pack FROM application_operations WHERE operation_id=$1', [operationId]);
    return rows[0] ? this.decode(rows[0]) : null;
  }
  async claim(record: OperationRecord) {
    const { recovery, ...metadata } = operationRecordSchema.parse(record);
    // Bounded, lossless housekeeping before admission; no request identity is discarded.
    if ((await this.capacity()).active >= 4096) await this.maintain(record.principalId, record.projectId);
    await this.db.execute('INSERT INTO application_operations(operation_id,metadata,recovery) VALUES($1,$2,$3) ON CONFLICT(operation_id) DO NOTHING',
      [record.operationId, JSON.stringify(metadata), recovery ? JSON.stringify(recovery) : null]);
    const found = await this.get(record.operationId);
    if (!found) throw Error('operation_unknown');
    return found;
  }
  async put(record: OperationRecord) {
    const { recovery, ...metadata } = operationRecordSchema.parse(record);
    const result = await this.db.execute('UPDATE application_operations SET metadata=$1,recovery=$2 WHERE operation_id=$3',
      [JSON.stringify(metadata), recovery ? JSON.stringify(recovery) : null, record.operationId]);
    if (!result.rowsAffected) throw Error('operation_unknown');
  }
  async list(principalId: string, projectId: string | null, after: string | null, objects: readonly string[] | 'all' = 'all', maps?: { objects: readonly string[] | 'all'; actions: readonly string[] }, noteActions?: readonly string[]) {
    const rows = await this.db.select<{ metadata: string; recovery: string | null; result_pack: string | null }[]>(`SELECT metadata,recovery,result_pack FROM application_operations
      WHERE json_extract(metadata,'$.principalId')=?1 AND json_extract(metadata,'$.projectId') IS ?2
      AND (?3 IS NULL OR operation_id>?3)
      AND (((json_extract(metadata,'$.object.kind') IS NULL OR json_extract(metadata,'$.object.kind')='note') AND ?11=1 AND (?4=1 OR json_extract(metadata,'$.noteId') IN(SELECT value FROM json_each(?5)))
      AND (json_extract(metadata,'$.command')<>'documents_export_source' OR ?9=1)
      AND (?4=1 OR json_extract(metadata,'$.result.noteId') IS NULL OR json_extract(metadata,'$.result.noteId') IN(SELECT value FROM json_each(?5)))
      AND NOT EXISTS(SELECT 1 FROM notes n WHERE (n.id=json_extract(metadata,'$.noteId') OR n.id=json_extract(metadata,'$.result.noteId'))
        AND (n.project_id IS NOT ?2 OR n.deleted_at IS NOT NULL))
      AND (json_extract(metadata,'$.noteId') IS NULL OR
        (json_extract(metadata,'$.command')='notes_create' AND coalesce(json_extract(metadata,'$.result.state'),'')<>'committed') OR
        EXISTS(SELECT 1 FROM notes n WHERE n.id=json_extract(metadata,'$.noteId')))
      ) OR (json_extract(metadata,'$.object.kind')='mindmap' AND ?6=1
        AND (json_extract(metadata,'$.command')<>'documents_export_source' OR ?10=1)
        AND (?7=1 OR json_extract(metadata,'$.object.id') IN(SELECT value FROM json_each(?8)))
        AND (EXISTS(SELECT 1 FROM mindmap_documents m WHERE m.id=json_extract(metadata,'$.object.id')) OR (json_extract(metadata,'$.command')='mindmaps_create' AND coalesce(json_extract(metadata,'$.result.state'),'')<>'committed'))
        AND NOT EXISTS(SELECT 1 FROM mindmap_documents m WHERE m.id=json_extract(metadata,'$.object.id') AND (m.project_id IS NOT ?2 OR m.deleted_at IS NOT NULL))))
      ORDER BY operation_id LIMIT 50`, [principalId, projectId, after, objects === 'all' ? 1 : 0, JSON.stringify(objects === 'all' ? [] : objects), maps?.actions.includes('read') ? 1 : 0, maps?.objects === 'all' ? 1 : 0, JSON.stringify(maps?.objects === 'all' ? [] : maps?.objects ?? []), noteActions?.includes('export') ? 1 : 0, maps?.actions.includes('export') ? 1 : 0, noteActions === undefined || noteActions.includes('read') ? 1 : 0]);
    return Promise.all(rows.map(r => this.decode(r)));
  }
  async profile(principalId: string) {
    const rows = await this.db.select<PrincipalProfile[]>('SELECT principal_id AS principalId,label,created_at AS createdAt,last_used_at AS lastUsedAt FROM application_principals WHERE principal_id=$1', [principalId]);
    return rows[0] ?? null;
  }
  async profiles() {
    return this.db.select<PrincipalProfile[]>('SELECT principal_id AS principalId,label,created_at AS createdAt,last_used_at AS lastUsedAt FROM application_principals ORDER BY last_used_at DESC,principal_id');
  }
  async rememberPrincipal(principalId: string, label: string) {
    if (!label.trim() || label.length > 100) throw Error('invalid_principal_label');
    await this.db.execute("INSERT INTO application_principals(principal_id,label,created_at,last_used_at) VALUES($1,$2,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(principal_id) DO UPDATE SET label=excluded.label,last_used_at=excluded.last_used_at", [principalId, label]);
  }
  async capacity(): Promise<OperationCapacity> {
    const rows = await this.db.select<{ active: number; archived: number; metadata_bytes: number; recovery_count: number; recovery_bytes: number }[]>('SELECT * FROM application_operation_capacity WHERE singleton=1');
    const r = rows[0]; if (!r) throw Error('operation_capacity_unavailable');
    return capacitySchema.parse({ active: r.active, archived: r.archived, metadataBytes: r.metadata_bytes, recoveryCount: r.recovery_count, recoveryBytes: r.recovery_bytes, activeLimit: 4096, recoveryLimit: 256, recoveryByteLimit: 8388608 });
  }
  async maintain(principalId: string, projectId: string | null) {
    const rows = await this.db.select<{ operation_id: string; metadata: string; recovery: null }[]>(`SELECT operation_id,metadata,recovery FROM application_operations
      WHERE archived=0 AND recovery IS NULL AND json_extract(metadata,'$.principalId')=$1 AND json_extract(metadata,'$.projectId') IS $2
      AND json_extract(metadata,'$.phase')='settled' AND json_extract(metadata,'$.result.state') NOT IN('unknown','awaiting_user')
      ORDER BY operation_id LIMIT 50`, [principalId, projectId]);
    let maintained = 0;
    for (const row of rows) {
      const record = await this.decode(row); if (!record.result) continue;
      const packed = await packResult(JSON.stringify(record.result));
      const compactMetadata = JSON.stringify({ ...record, recovery: undefined, result: { state: record.result.state, noteId: record.result.noteId } });
      const compressed = packed && new TextEncoder().encode(compactMetadata).length + packed.length < new TextEncoder().encode(row.metadata).length;
      const result = await this.db.execute(`UPDATE application_operations SET archived=1,metadata=$1,result_pack=$2
        WHERE operation_id=$3 AND metadata=$4 AND archived=0 AND recovery IS NULL`, [compressed ? compactMetadata : row.metadata, compressed ? packed : null, row.operation_id, row.metadata]);
      maintained += result.rowsAffected;
    }
    return maintained;
  }
  async principals() {
    const rows = await this.db.select<{ principal: string }[]>("SELECT json_extract(metadata,'$.principalId') AS principal FROM application_operations UNION SELECT principal_id AS principal FROM application_principals ORDER BY principal");
    return rows.map(r => r.principal);
  }
}
