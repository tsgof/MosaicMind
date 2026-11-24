import { invoke } from '@tauri-apps/api/core';
import { RESOURCE_LIMITS } from '../domain/documentResources';
import type { MarkdownMediaMime } from '../domain/markdownMedia';
import { trackResourceAccess } from './resourceResolver';
import { resourceId } from '../domain/resourceReferences';

// Hold the slot for an in-flight IPC request even if its view has closed.
// There is no background cache for media, only two explicitly loaded clips.
let slots = 0;
export function loadManagedMedia(noteId: string, id: string, mime: MarkdownMediaMime, ready: (url: string) => void, failed: (error: string) => void) {
  if (!resourceId(`mosaicmind-resource:${id}`)) throw new Error('资源逻辑身份无效。');
  if (slots >= 2) throw new Error('最多同时加载两个播放器，请先关闭一个。');
  slots++;
  let released = false, pending = true, reserved = true, url: string | undefined;
  const free = () => { if (reserved) { reserved = false; slots--; } };
  void trackResourceAccess(invoke<ArrayBuffer>('read_document_media', { noteId, id, mime })).then(bytes => {
    if (released) return;
    if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > RESOURCE_LIMITS.fileBytes)
      throw new Error('媒体内容为空、超限或读取结果无效。');
    url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    ready(url);
  }).catch(error => {
    if (!released) failed(typeof error === 'string' ? error : error instanceof Error ? error.message : '读取媒体失败，请重试。');
  }).finally(() => {
    pending = false;
    if (!url) free();
  });
  return () => {
    if (released) return;
    released = true;
    if (url) { URL.revokeObjectURL(url); url = undefined; }
    if (!pending) free();
  };
}
