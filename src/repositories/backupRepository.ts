import { decodeBackup, encodeBackup, legacyBackupDocument, type BackupPayload } from '../domain/backup';
import type { SqlClient } from './sqliteNoteRepository';
import { backupNoteSchema } from '../domain/backup';
import { RepositoryError } from '../domain/notes';
import { decodeNoteContent } from '../domain/noteContent';
import { invoke } from '@tauri-apps/api/core';
import { backupSummarySchema, restoreResultSchema, type DocumentBackupPort } from '../domain/documentBackup';

/** Native T12 adapter shares the existing database pool, tables and managed asset files.
 * Only one bounded content record crosses IPC; resource bytes stay in native streams. */
export class DocumentBackupRepository implements DocumentBackupPort {
  readonly formatVersion = 4;
  async begin(id: string, mode: 'create' | 'restore') {
    const value = await invoke<unknown>('begin_document_backup', { id, mode });
    return value === null ? null : backupSummarySchema.parse(value);
  }
  record(id: string, index: number) { return invoke<{ raw: string; key: string; noteId: string }>('document_backup_record', { id, index, targets: null }); }
  async check(id: string, index: number, targets: Parameters<DocumentBackupPort['check']>[2]) { await invoke('document_backup_record', { id, index, targets }); }
  async finish(id: string) { return backupSummarySchema.parse(await invoke('finish_document_backup', { id })); }
  async confirm(id: string) { return restoreResultSchema.parse(await invoke('confirm_document_restore', { id })); }
  async inspect() { return restoreResultSchema.array().parse(await invoke('inspect_document_restores')); }
  cancel(id: string) { return invoke<void>('cancel_document_backup', { id }); }
  release(id: string) { return invoke<void>('release_document_backup', { id }); }
}

export class BackupRepository {
  constructor(private readonly db: SqlClient) {}

  async export(): Promise<string> {
    // A single SELECT holds one SQLite read snapshot, including uncheckpointed WAL data.
    const rows = await this.db.select<{ id: string; title: string; content_json: string; plain_text: string; created_at: string; updated_at: string; deleted_at: string | null; revision: number }[]>(
      'SELECT id,title,content_json,plain_text,created_at,updated_at,deleted_at,revision FROM notes ORDER BY id',
    );
    return encodeBackup(rows.map(row => {
      const content = decodeNoteContent(row.content_json);
      return backupNoteSchema.parse({
      id: row.id, title: row.title, document: legacyBackupDocument(content), plainText: row.plain_text,
      createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at, revision: row.revision,
    }); }));
  }

  async restore(file: string, operationId: string): Promise<number> {
    const payload: BackupPayload = await decodeBackup(file);
    // Deterministic UUIDs per restoration intent: retrying the same intent cannot duplicate copies.
    const notes = await Promise.all(payload.notes.map(async note => {
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(operationId + note.id)));
      bytes[6] = (bytes[6]! & 15) | 80;
      bytes[8] = (bytes[8]! & 63) | 128;
      const hex = Array.from(bytes.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
      return { ...note, id: [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-'), content: JSON.stringify(note.document) };
    }));
    const request = JSON.stringify({ kind: 'restore', notes });
    await this.db.execute('INSERT INTO note_operations(operation_id,request_json) VALUES($1,$2) ON CONFLICT(operation_id) DO NOTHING', [operationId, request]);
    const receipts = await this.db.select<{ request_json: string; result_json: string }[]>('SELECT request_json,result_json FROM note_operations WHERE operation_id=$1', [operationId]);
    const receipt = receipts[0];
    if (!receipt || receipt.request_json !== request || receipt.result_json !== String(notes.length)) throw new RepositoryError('storage', '恢复结果无法确认，请使用同一次恢复操作重试。');
    return notes.length;
  }
}
