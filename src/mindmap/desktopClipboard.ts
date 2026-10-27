import { invoke } from '@tauri-apps/api/core';
import { clipboardRecordSchema, type SystemClipboardPort } from './clipboard';
export const desktopClipboard: SystemClipboardPort = {
  read: async () => clipboardRecordSchema.parse(await invoke<unknown>('mindmap_clipboard_read')),
  write: async (text, token) =>
    clipboardRecordSchema.parse(await invoke<unknown>('mindmap_clipboard_write', { text, token })),
};
