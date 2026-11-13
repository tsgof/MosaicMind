import { invoke } from '@tauri-apps/api/core';
import { getRectangleByElements, type PlaitBoard } from '@plait/core';
import { renderWhiteboardPng } from './png';
import { validateWhiteboard, WHITEBOARD_LIMITS, type WhiteboardDocument, type Json } from './domain';
import { readManagedImage } from '../services/resourceResolver';

export interface BoardExport { id: string; documentId: string; sessionId: string; version: number; format: 'drawnix' | 'png'; bytes: Uint8Array; phase: 'ready' | 'staged' | 'published' | 'cancelled' | 'unknown'; path?: string }
export function drawnixExchange(document: WhiteboardDocument) {
  validateWhiteboard(document);
  return { type: 'drawnix' as const, version: 1, source: 'MosaicMind', elements: document.elements, viewport: document.viewport, theme: document.theme };
}
export function parseDrawnix(input: unknown, base: WhiteboardDocument): WhiteboardDocument {
  if (!input || typeof input !== 'object') throw Error('invalid_import');
  const v = input as Record<string, unknown>;
  if (v.type !== 'drawnix' || v.version !== 1 || Object.keys(v).some(k => !['type', 'version', 'source', 'elements', 'viewport', 'theme'].includes(k))) throw Error('unsupported_import_version');
  return validateWhiteboard({ ...base, elements: v.elements, viewport: v.viewport, theme: v.theme ?? base.theme });
}
export async function exchangeWithImages(document: WhiteboardDocument) {
  const exchange = structuredClone(drawnixExchange(document)); let bytes = 0;
  const encoded = new Map<string, string>();
  async function walk(v: Json | undefined): Promise<void> {
    if (Array.isArray(v)) { for (const x of v) await walk(x); }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
      if (k === 'url' && typeof x === 'string') {
        let url = encoded.get(x);
        if (!url) {
          const image = await readManagedImage(document.id, x.slice(22)); bytes += image.bytes.length;
          if (bytes > WHITEBOARD_LIMITS.imageBytes) throw Error('resource_budget');
          let raw = ''; for (let offset = 0; offset < image.bytes.length; offset += 8192) raw += String.fromCharCode(...image.bytes.slice(offset, offset + 8192));
          url = `data:${image.mime};base64,${btoa(raw)}`; encoded.set(x, url);
        } v[k] = url;
      } else await walk(x);
    }
  }
  await walk(exchange.elements); return exchange;
}
export async function pngBytes(board: PlaitBoard): Promise<Uint8Array> {
  if (!board.children.length) throw Error('empty_canvas');
  const bounds = getRectangleByElements(board, board.children, false);
  if (bounds.width > 16384 || bounds.height > 16384 || bounds.width * bounds.height > 32 * 1024 * 1024) throw Error('export_budget: PNG 最多 32M 像素、单边 16384；请缩小画布范围或导出 .drawnix');
  const image = await renderWhiteboardPng(board);
  if (!image?.startsWith('data:image/png;base64,')) throw Error('png_generation_failed');
  const data = Uint8Array.from(atob(image.split(',')[1]!), c => c.charCodeAt(0));
  if (!data.length || data.length > 64 * 1024 * 1024) throw Error('export_budget'); return data;
}
export async function stageBoardExport(task: BoardExport) {
  const result = await invoke<{ id: string; path: string } | null>('mindmap_stage_export', { id: task.id, exchange: null, artifact: { format: task.format, data: Array.from(task.bytes) } });
  if (result) { task.phase = 'staged'; task.path = result.path; } else task.phase = 'cancelled'; return result;
}
export async function finishBoardExport(task: BoardExport, publish: boolean) {
  const receipt = await invoke<{ published: boolean; path: string; files?: { name: string; sha256: string; size: number }[] }>('mindmap_finish_export', { id: task.id, publish });
  task.phase = receipt.published ? 'published' : 'cancelled'; return receipt;
}
