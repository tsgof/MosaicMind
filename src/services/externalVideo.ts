import { invoke } from '@tauri-apps/api/core';
import { RESOURCE_LIMITS } from '../domain/documentResources';
import { externalMp4Url } from '../domain/markdownExternalVideo';

// One external video across the workspace, including pending transfer. No persistent cache.
let occupied = false;
export function loadConfirmedExternalVideo(raw: string) {
  const url = externalMp4Url(raw);
  if (!url) throw new Error('外链视频地址无效。');
  if (occupied) throw new Error('请先关闭另一个外链播放器或等待取消完成。');
  const id = crypto.randomUUID();
  occupied = true;
  let released = false, pending = true, objectUrl: string | undefined;
  const ready = invoke<ArrayBuffer>('download_external_video', { id, url: url.href }).then(bytes => {
    if (released) return undefined;
    if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > RESOURCE_LIMITS.fileBytes)
      throw new Error('视频返回内容无效或超限。');
    return objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  }).finally(() => {
    pending = false;
    if (!objectUrl) occupied = false;
  });
  return { ready, release() {
    if (released) return;
    released = true;
    if (pending) void invoke('cancel_external_video', { id }).catch(() => undefined);
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = undefined; }
    if (!pending) occupied = false;
  } };
}
