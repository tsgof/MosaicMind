import { invoke } from '@tauri-apps/api/core';
import { resourceId } from '../domain/resourceReferences';

export interface ManagedImage { bytes: number[]; mime: string; name: string }
export const readManagedImage = (noteId: string, id: string): Promise<ManagedImage> => invoke('read_document_resource', { noteId, id });
const pendingAccess = new Set<Promise<unknown>>();
export async function trackResourceAccess<T>(task: Promise<T>): Promise<T> {
  pendingAccess.add(task);
  try { return await task; } finally { pendingAccess.delete(task); }
}
export async function verifyManagedImage(noteId: string, id: string): Promise<void> {
  return trackResourceAccess(invoke<void>('verify_document_resource', { noteId, id }));
}
export async function saveManagedAttachment(noteId: string, id: string): Promise<boolean> {
  if (!resourceId(`mosaicmind-resource:${id}`)) throw new Error('资源逻辑身份无效。');
  return trackResourceAccess(invoke<boolean>('save_document_attachment', { noteId, id }));
}
export async function flushResourceAccess(): Promise<void> { await Promise.allSettled([...pendingAccess]); }

type ImagePorts = { read: typeof readManagedImage; create(blob: Blob): string; revoke(url: string): void };
const imagePorts: ImagePorts = { read: readManagedImage, create: blob => URL.createObjectURL(blob), revoke: url => URL.revokeObjectURL(url) };

/** Bounded authorized bytes; object URLs exist only while leased. Pending reads
 * reserve their maximum size and are never evicted into uncounted native work. */
export function createManagedImageCache(ports: ImagePorts, limits = { entries: 16, bytes: 32 * 1024 * 1024, idleMs: 30_000 }) {
  type Listener = { ready(url: string, name: string): void; failed(message: string): void };
  type Entry = { noteId: string; listeners: Set<Listener>; size: number; data?: Uint8Array; mime?: string; name: string; url?: string; timer?: ReturnType<typeof setTimeout>; pending: boolean; discard?: boolean };
  const entries = new Map<string, Entry>();
  let created = 0, revoked = 0, reads = 0, hits = 0;
  const bytes = () => [...entries.values()].reduce((n, e) => n + e.size, 0);
  const drop = (key: string, entry: Entry) => {
    clearTimeout(entry.timer);
    if (entry.url) { ports.revoke(entry.url); revoked++; delete entry.url; }
    if (entries.get(key) === entry) entries.delete(key);
  };
  const room = (reserve: number) => {
    for (const [key, entry] of entries) {
      if (entries.size < limits.entries && bytes() + reserve <= limits.bytes) break;
      if (!entry.pending && !entry.listeners.size) drop(key, entry);
    }
    return entries.size < limits.entries && bytes() + reserve <= limits.bytes;
  };
  return {
    lease(noteId: string, id: string, ready: Listener['ready'], failed: Listener['failed']) {
      const key = `${noteId}:${id}`, listener = { ready, failed };
      let entry = entries.get(key);
      if (!entry) {
        const reserve = 8 * 1024 * 1024;
        if (!room(reserve)) { queueMicrotask(() => { if (!disposed) failed('图片缓存已满；离开部分图片后可重试。'); }); let disposed = false; return () => { disposed = true; }; }
        entry = { noteId, listeners: new Set(), size: reserve, name: '', pending: true };
        entries.set(key, entry); reads++;
        const owner = entry;
        void ports.read(noteId, id).then(result => {
          if (!['image/png', 'image/jpeg'].includes(result.mime) || !result.bytes.length || result.bytes.length > reserve) throw new Error('受管图片类型或大小无效。');
          owner.pending = false;
          if (!owner.listeners.size) { drop(key, owner); return; }
          owner.data = new Uint8Array(result.bytes); owner.size = owner.data.byteLength; owner.mime = result.mime; owner.name = result.name;
          owner.url = ports.create(new Blob([owner.data as Uint8Array<ArrayBuffer>], { type: owner.mime })); created++;
          for (const current of owner.listeners) current.ready(owner.url, owner.name);
        }).catch(error => {
          owner.pending = false;
          const message = typeof error === 'string' ? error : error instanceof Error ? error.message : '受管图片读取失败。';
          for (const current of owner.listeners) current.failed(message);
          drop(key, owner);
        });
      } else { hits++; clearTimeout(entry.timer); entries.delete(key); entries.set(key, entry); }
      entry.listeners.add(listener);
      if (entry.data) {
        if (!entry.url) { entry.url = ports.create(new Blob([entry.data as Uint8Array<ArrayBuffer>], { type: entry.mime ?? 'image/png' })); created++; }
        const owner = entry;
        queueMicrotask(() => { if (owner.listeners.has(listener) && owner.url) ready(owner.url, owner.name); });
      }
      let disposed = false;
      return () => {
        if (disposed) return; disposed = true;
        entry.listeners.delete(listener);
        if (entries.get(key) !== entry) return;
        if (entry.listeners.size) return;
        if (entry.url) { ports.revoke(entry.url); revoked++; delete entry.url; }
        if (!entry.pending) {
          if (entry.discard) drop(key, entry);
          else entry.timer = setTimeout(() => drop(key, entry), limits.idleMs);
        }
      };
    },
    retain(noteId: string, id: string, url: string) {
      const entry = entries.get(`${noteId}:${id}`);
      if (!entry?.url || entry.url !== url || entry.discard) return null;
      return this.lease(noteId, id, () => {}, () => {});
    },
    clear(noteId?: string) { for (const [key, entry] of entries) if (!noteId || entry.noteId === noteId) { entry.discard = true; if (!entry.listeners.size && !entry.pending) drop(key, entry); } },
    diagnostics: () => ({ entries: entries.size, bytes: bytes(), pending: [...entries.values()].filter(e => e.pending).length, leases: [...entries.values()].reduce((n,e) => n+e.listeners.size,0), created, revoked, reads, hits }),
  };
}
export const managedImageCache = createManagedImageCache(imagePorts);

/** Pin an already mounted Blob without allocating bytes or rereading other images. */
export function retainManagedImage(noteId: string, id: string, url: string) {
  return managedImageCache.retain(noteId, id, url);
}

/** A lease owns exactly one object URL. Late reads after disposal never allocate an URL. */
export function managedImageLease(noteId: string, id: string, ready: (url: string, name: string) => void, failed: (message: string) => void,
  ports?: ImagePorts) {
  return (ports ? createManagedImageCache(ports) : managedImageCache).lease(noteId, id, ready, failed);
}
