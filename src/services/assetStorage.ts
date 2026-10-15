import { invoke } from '@tauri-apps/api/core';

export async function createAssetStorage() {
  const id = crypto.randomUUID();
  await invoke('begin_asset_write', { id });
  return {
    write: async (chunk: Uint8Array) => { await invoke('append_asset_chunk', { id, chunk: Array.from(chunk) }); },
    finish: async () => { await invoke('finish_asset_write', { id }); return `mosaicmind-asset://${id}`; },
    discard: async () => { await invoke('discard_asset_write', { id }); },
  };
}

export async function openStoredAsset(id: string): Promise<void> { await invoke('open_stored_asset', { id }); }

export async function readStoredAsset(source: string): Promise<Uint8Array> {
  const id = source.replace(/^mosaicmind-asset:\/\//, '');
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) throw new Error('素材存储位置无效。');
  return new Uint8Array(await invoke<number[]>('read_stored_asset', { id }));
}
