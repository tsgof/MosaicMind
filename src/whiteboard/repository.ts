import { invoke } from '@tauri-apps/api/core';
import { validateWhiteboard, type WhiteboardDocument } from './domain';
import type { PreparedResource } from '../domain/documentResources';
export interface BoardRecord { document: WhiteboardDocument; revision: number; deletedAt: string | null }
export interface BoardSummary { id: string; title: string; projectId: string | null; revision: number; deletedAt: string | null; updatedAt: string }
export interface BoardRequest { operationId: string; documentId: string; sessionId: string; localVersion: number; expectedRevision: number; kind: 'create' | 'copy' | 'save' | 'trash' | 'restore'; sourceDocumentId?: string; snapshot: WhiteboardDocument }
export interface BoardIntent { value: BoardRequest; request: string; requestHash: string }
export interface BoardReceipt { operationId: string; requestHash: string; documentId: string; sessionId: string; localVersion: number; revision: number; deletedAt: string | null }
export interface BoardCheckpoint { sessionId: string; generation: number; record: BoardRecord; baseline: WhiteboardDocument; localVersion: number; savedVersion: number; pending: BoardIntent | null; recoveryHold: boolean }
export interface BoardTask { operationId: string; principal: string; projectId: string | null; documentId: string | null; request: string; result: unknown; saveIntent?: BoardIntent }
export interface WhiteboardRepository {
  list(projectId: string | null, trash: boolean, offset: number): Promise<{ items: BoardSummary[]; more: boolean }>;
  load(id: string): Promise<BoardRecord | null>;
  commit(intent: BoardIntent): Promise<BoardReceipt>;
  receipt(intent: BoardIntent): Promise<BoardReceipt | null>;
  checkpoint(record: BoardCheckpoint, effectTask?: BoardTask): Promise<void>;
  checkpoints(): Promise<BoardCheckpoint[]>;
  clearCheckpoint(sessionId: string, generation: number): Promise<void>;
  task(id: string, value?: BoardTask): Promise<BoardTask | null>;
  attach(documentId: string, file: PreparedResource): Promise<void>;
}
export async function boardIntent(value: BoardRequest): Promise<BoardIntent> {
  const fixed = structuredClone(value), request = JSON.stringify(fixed);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request));
  return { value: fixed, request, requestHash: Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('') };
}
export class NativeWhiteboardRepository implements WhiteboardRepository {
  list(projectId: string | null, trash = false, offset = 0) { return invoke<{ items: BoardSummary[]; more: boolean }>('whiteboard_list', { projectId, trash, offset }); }
  async load(id: string) { const r = await invoke<BoardRecord | null>('whiteboard_load', { id }); if (r) r.document = validateWhiteboard(r.document); return r; }
  commit(intent: BoardIntent) { return invoke<BoardReceipt>('whiteboard_commit', { request: intent.request, requestHash: intent.requestHash }); }
  receipt(intent: BoardIntent) { return invoke<BoardReceipt | null>('whiteboard_receipt', { operationId: intent.value.operationId, requestHash: intent.requestHash }); }
  checkpoint(record: BoardCheckpoint, effectTask?: BoardTask) { return invoke<void>('whiteboard_checkpoint', { record, effectTask: effectTask ?? null }); }
  checkpoints() { return invoke<BoardCheckpoint[]>('whiteboard_checkpoints'); }
  clearCheckpoint(sessionId: string, generation: number) { return invoke<void>('whiteboard_clear_checkpoint', { sessionId, generation }); }
  task(id: string, value?: BoardTask) { return invoke<BoardTask | null>('whiteboard_task', { id, value: value ?? null }); }
  attach(documentId: string, file: PreparedResource) { return invoke<void>('whiteboard_attach', { documentId, file }); }
}
