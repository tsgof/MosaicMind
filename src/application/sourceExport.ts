import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import { nativeExportFiles } from '../services/documentExport';
import { validateDocument } from '../mindmap/domain';
import { requests, type ApplicationResult } from './contracts';
import type { OperationRecord } from './operationRepository';

const mapFileSchema = z.strictObject({ published: z.boolean(), path: z.string(), files: z.array(z.strictObject({ name: z.string(), sha256: z.string().length(64), size: z.number().int().nonnegative() })).max(1) });
/** Only called by trusted UI after fixed snapshot approval. No path is accepted from the model. */
export async function publishSourceExport(record: OperationRecord, permitted: () => boolean | Promise<boolean>): Promise<NonNullable<ApplicationResult['data']['file']> | null> {
  const snapshot = record.recovery?.exportSnapshot, a = requests.documents_export_source.parse(record.recovery?.args);
  if (!snapshot || !await permitted()) throw Error('permission_denied');
  if (snapshot.kind === 'mindmap') {
    const document = validateDocument(snapshot.document);
    const result = await invoke('mindmap_stage_export', { id: a.operationId, exchange: { format: 'mosaicmind-mindmap', formatVersion: 1, document }, artifact: null });
    if (!result) return null;
    if (!await permitted()) { await invoke('mindmap_finish_export', { id: a.operationId, publish: false }); throw Error('permission_denied'); }
    const file = mapFileSchema.parse(await invoke('mindmap_finish_export', { id: a.operationId, publish: true }));
    if (!file.published) throw Error('unknown');
    return { published: true, location: file.path, files: file.files };
  }
  let result = await nativeExportFiles.inspect(a.operationId);
  if (!result) result = await nativeExportFiles.select({ id: a.operationId, noteId: a.object.id, projectId: a.projectId, version: 0, revision: a.expectedRevision,
    title: snapshot.title, source: snapshot.source, bom: snapshot.bom, eol: snapshot.eol, status: 'saved', mode: 'markdown', targets: [], rejected: 0 });
  if (!result) return null;
  if (result.state === 'authorized' || result.state === 'preparing' || result.state === 'failed') result = await nativeExportFiles.prepare(a.operationId);
  if (!await permitted()) { await nativeExportFiles.cancel(a.operationId); throw Error('permission_denied'); }
  if (result.state === 'ready') await nativeExportFiles.publish(a.operationId, false);
  const checked = await nativeExportFiles.inspect(a.operationId);
  if (checked?.state !== 'published' || !checked.location || checked.files.length !== 1) throw Error('unknown');
  return { published: true, location: checked.location, files: checked.files };
}
