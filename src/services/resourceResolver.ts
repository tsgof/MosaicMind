import { invoke } from '@tauri-apps/api/core';
import { resourceId } from '../domain/resourceReferences';

export interface ManagedImage { bytes: number[]; mime: string; name: string }
export const readManagedImage = (noteId: string, id: string): Promise<ManagedImage> => invoke('read_document_resource', { noteId, id });
const pendingAccess = new Set<Promise<unknown>>();
export async function saveManagedAttachment(noteId: string, id: string): Promise<boolean> {
  if (!resourceId(`mosaicmind-resource:${id}`)) throw new Error('资源逻辑身份无效。');
  const task = invoke<boolean>('save_document_attachment', { noteId, id }); pendingAccess.add(task);
  try { return await task; } finally { pendingAccess.delete(task); }
}
export async function flushResourceAccess(): Promise<void> { await Promise.allSettled([...pendingAccess]); }

/** A lease owns exactly one object URL. Late reads after disposal never allocate an URL. */
export function managedImageLease(noteId: string, id: string, ready: (url: string, name: string) => void, failed: (message: string) => void,
  ports = { read: readManagedImage, create: (blob: Blob) => URL.createObjectURL(blob), revoke: (url: string) => URL.revokeObjectURL(url) }) {
  let disposed = false, url: string | null = null;
  void ports.read(noteId, id).then(result => {
    if (disposed) return;
    if (!['image/png', 'image/jpeg'].includes(result.mime) || !result.bytes.length || result.bytes.length > 8 * 1024 * 1024) throw new Error('受管图片类型或大小无效。');
    url = ports.create(new Blob([new Uint8Array(result.bytes)], { type: result.mime })); ready(url, result.name);
  }).catch(error => { if (!disposed) failed(typeof error === 'string' ? error : error instanceof Error ? error.message : '受管图片读取失败。'); });
  return () => { disposed = true; if (url) { ports.revoke(url); url = null; } };
}
