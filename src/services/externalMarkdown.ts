import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import type { LibraryFolderEntry } from './libraryFolderHandoff';

const opened = z.strictObject({ path: z.string(), disk: z.string().nullable(), draft: z.string(), conflict: z.boolean(),
  pending_id: z.uuid().nullable(), pending_source: z.string().nullable(), previous_source: z.string().nullable() });
const receipt = z.strictObject({ state: z.enum(['saved', 'blocked', 'conflict', 'unknown']), message: z.string() });
export type ExternalFile = z.infer<typeof opened> & { id: string };
export type FileSave = { operationId: string; source: string };
export const externalMarkdown = {
  async open(offerId?: string, entry?: LibraryFolderEntry): Promise<ExternalFile | null> {
    const id = crypto.randomUUID();
    const response = opened.nullable().parse(await invoke('open_external_markdown', { id, offerId: offerId ?? null, entry: entry ?? null }));
    return response && { ...response, id };
  },
  confirm: (id: string) => invoke<void>('confirm_external_markdown', { id }),
  checkpoint: (id: string, draft: string) => invoke<void>('checkpoint_external_markdown', { id, draft }),
  close: (id: string, discard: boolean) => invoke<void>('close_external_markdown', { id, discard }),
  compare: (id: string) => invoke<string>('compare_external_markdown', { id }),
  async reveal(id: string) {
    return z.enum(['selected', 'folder_opened']).parse(await invoke('reveal_external_markdown', { id }));
  },
  async save(id: string, request: FileSave) { return receipt.parse(await invoke('save_external_markdown', { id, ...request })); },
  async copy(source: string) {
    const id = crypto.randomUUID();
    const artifact = { format: 'md', data: Array.from(new TextEncoder().encode(source)) };
    const selected = await invoke<{ path: string } | null>('mindmap_stage_export', { id, exchange: null, artifact });
    if (!selected) return null;
    const reply = await invoke<{ published: boolean; path: string }>('mindmap_finish_export', { id, publish: true });
    if (!reply.published) throw new Error('另存结果未确认，请检查所选路径，不自动重试。');
    return reply.path;
  },
};

// Normal app close waits for the session's private checkpoint, never writes the external file.
let active: (() => Promise<boolean>) | undefined;
export function bindExternalMarkdownClose(flush: () => Promise<boolean>) {
  active = flush;
  return () => { if (active === flush) active = undefined; };
}
export function flushExternalMarkdown() { return active?.() ?? Promise.resolve(true); }
