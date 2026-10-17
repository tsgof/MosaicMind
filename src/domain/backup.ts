import { z } from 'zod';
import { documentSchema, RepositoryError } from './notes';
import type { NoteContent } from './noteContent';

export function legacyBackupDocument(content: NoteContent) {
  if (content.format === 'markdown') throw new RepositoryError('invalid', '当前 v1 备份不支持 Markdown 文档，未导出任何内容。完整文档备份将在后续阶段提供。');
  return content.document;
}

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
const timestamp = z.string().datetime();
export const backupNoteSchema = z.object({
  id: z.string().uuid(), title: z.string().max(200), document: documentSchema,
  plainText: z.string().max(4_000_000), createdAt: timestamp, updatedAt: timestamp,
  deletedAt: timestamp.nullable(), revision: z.number().int().positive(),
}).strict();
const payloadSchema = z.object({
  format: z.literal('mosaicmind-notes'), version: z.literal(1),
  createdAt: timestamp, notes: z.array(backupNoteSchema).max(10000),
}).strict().refine(payload => new Set(payload.notes.map(note => note.id)).size === payload.notes.length, 'Duplicate note IDs');
export type BackupPayload = z.infer<typeof payloadSchema>;
const envelopeSchema = z.object({ payload: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();

function checkSize(text: string) {
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) throw new Error('Backup too large');
  // Reject excessive nesting before recursive document schema parsing.
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (const char of text) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') { if (++depth > 64) throw new Error('Backup nesting too deep'); }
    else if (char === '}' || char === ']') depth--;
  }
}

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function encodeBackup(notes: BackupPayload['notes']): Promise<string> {
  const payload = JSON.stringify(payloadSchema.parse({ format: 'mosaicmind-notes', version: 1, createdAt: new Date().toISOString(), notes }));
  checkSize(payload);
  const file = JSON.stringify({ payload, sha256: await digest(payload) });
  checkSize(file);
  return file;
}

export async function decodeBackup(file: string): Promise<BackupPayload> {
  try {
    checkSize(file);
    const envelope = envelopeSchema.parse(JSON.parse(file) as unknown);
    if (await digest(envelope.payload) !== envelope.sha256) throw new Error('Checksum mismatch');
    checkSize(envelope.payload);
    return payloadSchema.parse(JSON.parse(envelope.payload) as unknown);
  } catch {
    throw new RepositoryError('invalid', '备份校验失败：文件可能损坏、版本不受支持或超过 32 MB 限制。当前数据未改变。');
  }
}
