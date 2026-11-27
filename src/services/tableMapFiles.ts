import { invoke } from '@tauri-apps/api/core';
import { geoJsonLimits, parseManagedGeoJson } from '../domain/managedGeoJson';
import { resourceId } from '../domain/resourceIdentity';

export function tableMapUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error('请输入完整的 HTTPS 地图 URL。'); }
  if (raw.length > 2048 || /[\p{Cc}]/u.test(raw) || url.protocol !== 'https:' || url.username || url.password || url.port ||
      !url.hostname.includes('.') || /^[\d.]+$/u.test(url.hostname) || url.hostname.endsWith('.'))
    throw new Error('只接受不含登录凭据、使用默认端口的公网 HTTPS 域名。');
  url.hash = '';
  return url;
}

export async function readManagedGeoJson(noteId: string, uri: string) {
  const id = resourceId(uri);
  if (!id) throw new Error('无效的受管地图附件。');
  return parseManagedGeoJson(new Uint8Array(await invoke<ArrayBuffer>('read_document_geojson', { noteId, id })));
}

export async function prepareLocalMap(file: File) {
  if (!/\.(?:geojson|json)$/iu.test(file.name) || file.size > geoJsonLimits.bytes)
    throw new Error('请选择不超过 2 MiB 的 .geojson 或 .json 文件。');
  parseManagedGeoJson(new Uint8Array(await file.arrayBuffer()));
  return file;
}

export async function downloadConfirmedMap(url: URL, taskId: string) {
  const bytes = await invoke<ArrayBuffer>('download_map_geojson', { id: taskId, url: url.href });
  parseManagedGeoJson(new Uint8Array(bytes));
  return new File([bytes], `${url.hostname.slice(0, 128)}.geojson`, { type: 'application/geo+json' });
}
export const cancelMapDownload = (id: string) => invoke('cancel_map_geojson', { id });
