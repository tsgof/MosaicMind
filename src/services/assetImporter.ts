import { assetInputSchema, assetKindForMime, type Asset, type ProcessingStatus } from '../domain/library';
import { IncrementalSha256 } from './sha256';
export interface ImportSource { name: string; type?: string; size?: number; stream?: () => ReadableStream<Uint8Array>; text?: () => Promise<string>; url?: string; storage?: { write(chunk: Uint8Array): Promise<void>; finish(): Promise<string>; discard(): Promise<void> }; onProgress?: (read: number, total: number) => void; }
export interface AssetImportRepository { findByHash(hash: string): Promise<Asset | null>; create(asset: Omit<Asset, 'id' | 'importedAt' | 'processingStatus' | 'processingError' | 'aiAnalysisStatus' | 'folderId' | 'favorite' | 'noteId' | 'deletedAt'>): Promise<Asset>; updateStatus(id: string, status: ProcessingStatus, error?: string | null): Promise<void>; }
export interface ImportResult { asset: Asset; duplicate: boolean; }
export async function importAsset(source: ImportSource, repository: AssetImportRepository, options: { projectId?: string | null; domain?: string | null } = {}): Promise<ImportResult> {
  const mime = source.type || 'application/octet-stream'; const kind = assetKindForMime(mime, source.name); if (!kind) { await source.storage?.discard(); throw new Error(`不支持的资料类型：${mime}`); }
  let storageFinalized = false;
  try {
  const { hash, sizeBytes } = source.url ? hashBytes(new TextEncoder().encode(source.url)) : source.text ? hashBytes(new TextEncoder().encode(await source.text())) : await hashStream(source.stream, source.storage?.write, source.onProgress, source.size);
  const duplicate = await repository.findByHash(hash); if (duplicate) { await source.storage?.discard(); return { asset: duplicate, duplicate: true }; }
  const parsed = assetInputSchema.parse({ originalFileName: source.name, source: source.url ?? source.name, sha256: hash, mimeType: mime, kind, sizeBytes: source.size ?? sizeBytes, projectId: options.projectId ?? null, domain: options.domain ?? null });
  const storedSource = source.storage ? await source.storage.finish() : parsed.source; storageFinalized = !!source.storage;
  try { return { asset: await repository.create({ ...parsed, source: storedSource, projectId: parsed.projectId ?? null, domain: parsed.domain ?? null }), duplicate: false }; }
  catch (error) { if (storageFinalized) await source.storage?.discard(); throw error; }
  } catch (error) { if (!storageFinalized) await source.storage?.discard(); throw error; }
}
function hashBytes(bytes: Uint8Array): { hash: string; sizeBytes: number } { const hasher = new IncrementalSha256(); hasher.update(bytes); return { hash: hasher.digest(), sizeBytes: bytes.byteLength }; }
async function hashStream(factory: ImportSource['stream'], persist?: (chunk: Uint8Array) => Promise<void>, onProgress?: (read: number, total: number) => void, total = 0): Promise<{ hash: string; sizeBytes: number }> { if (!factory) throw new Error('导入源不可读'); const hasher = new IncrementalSha256(); let sizeBytes = 0; const reader = factory().getReader(); try { while (true) { const part = await reader.read(); if (part.done) break; const bytes = part.value; hasher.update(bytes); if (persist) await persist(bytes); sizeBytes += bytes.byteLength; onProgress?.(sizeBytes, total); await new Promise<void>(resolve => setTimeout(resolve, 0)); } } finally { reader.releaseLock(); } return { hash: hasher.digest(), sizeBytes }; }
