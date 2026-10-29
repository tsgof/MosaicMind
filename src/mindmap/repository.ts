import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import { validateDocument, type MapRecord, type MindmapDocument } from './domain';

interface RequestBase {
  operationId: string;
  mapId: string;
  sessionId: string;
  localVersion: number;
  expectedRevision: number;
  snapshot: MindmapDocument;
}
export type Request = RequestBase & (
  | { kind: 'history'; sourceRevision: number }
  | { kind: 'create' | 'save' | 'trash' | 'restore'; sourceRevision?: never }
);
export interface Intent {
  request: string;
  requestHash: string;
  value: Request;
}
export interface Receipt {
  operationId: string;
  requestHash: string;
  mapId: string;
  revision: number;
  localVersion: number;
  deletedAt: string | null;
  updatedAt: string;
}
export interface MapSummary {
  id: string;
  title: string;
  revision: number;
  updatedAt: string;
  deletedAt: string | null;
}
export interface MapList {
  version?: number;
  items: MapSummary[];
  more: boolean;
}
export interface VersionList {
  mapId: string;
  currentRevision: number;
  items: { revision: number; createdAt: string; title: string }[];
}
export interface VersionSnapshot {
  mapId: string;
  currentRevision: number;
  revision: number;
  createdAt: string;
  document: MindmapDocument;
}
export interface ViewState {
  viewport: { x: number; y: number; zoom: number };
  selection: string[];
  outline: boolean;
  inspector: boolean;
}
export const viewSchema = z.object({
  viewport: z.object({ x: z.number().finite(), y: z.number().finite(), zoom: z.number().min(0.05).max(3) }),
  selection: z.array(z.string()).max(5000),
  outline: z.boolean(),
  inspector: z.boolean(),
});
export interface Checkpoint {
  recoveryOf?: string | null;
  sessionId: string;
  generation: number;
  document: MindmapDocument;
  baseline: MindmapDocument;
  revision: number;
  version: number;
  savedVersion: number;
  pending: Intent | null;
  edit: { topicId: string; text: string } | null;
  deletedAt: string | null;
  view: ViewState;
}
export interface MapMetadata { projectId: string | null; revision: number; deletedAt: string | null }
export interface SavedMapPage {
  header: Omit<MindmapDocument, 'topics' | 'relationships' | 'backgroundImage'>;
  summaryOnly?: boolean; hasBackgroundImage: boolean; topics: MindmapDocument['topics']; total: number; nextOffset: number | null; relationshipsTotal: number;
}
export interface MindmapRepository {
  metadata?(mapId: string): Promise<MapMetadata | null>;
  savedPage?(mapId: string, projectId: string | null, revision: number, offset: number, limit: number, summary?: boolean): Promise<SavedMapPage>;
  list(projectId: string | null, query: string, trash: boolean, offset: number, recent: boolean, expectedVersion?: number): Promise<MapList>;
  load(mapId: string): Promise<MapRecord | null>;
  versions(mapId: string): Promise<VersionList>;
  version(mapId: string, revision: number, expectedRevision: number): Promise<VersionSnapshot>;
  commit(intent: Intent): Promise<Receipt>;
  receipt(intent: Intent): Promise<Receipt | null>;
  checkpoint(record: Checkpoint): Promise<void>;
  checkpoints(): Promise<Checkpoint[]>;
  clearCheckpoint(sessionId: string, generation: number): Promise<void>;
  view(mapId: string, state?: ViewState): Promise<ViewState | null>;
  clearRecent(projectId: string | null): Promise<void>;
}
export async function makeIntent(value: Request): Promise<Intent> {
  const fixed = structuredClone(value),
    request = JSON.stringify(fixed);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request));
  return {
    value: fixed,
    request,
    requestHash: Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join(''),
  };
}
export class NativeMindmapRepository implements MindmapRepository {
  metadata(mapId: string) { return invoke<MapMetadata | null>('mindmap_metadata', { mapId }); }
  savedPage(mapId: string, projectId: string | null, revision: number, offset: number, limit: number, summary = false) {
    return invoke<SavedMapPage>('mindmap_read_page', { mapId, projectId, revision, offset, limit, summary });
  }
  versions(mapId: string) {
    return invoke<VersionList>('mindmap_versions', { mapId });
  }
  async version(mapId: string, revision: number, expectedRevision: number) {
    const result = await invoke<VersionSnapshot>('mindmap_version', { mapId, revision, expectedRevision });
    validateDocument(result.document);
    if (result.mapId !== mapId || result.document.id !== mapId || result.revision !== revision || result.currentRevision !== expectedRevision)
      throw Error('stale_preview：版本身份不符');
    return result;
  }
  list(projectId: string | null, query: string, trash: boolean, offset: number, recent: boolean, expectedVersion?: number) {
    return invoke<MapList>('mindmap_list', { projectId, query, trash, offset, recent, expectedVersion: expectedVersion ?? null });
  }
  async load(mapId: string) {
    const r = await invoke<MapRecord | null>('mindmap_load', { mapId });
    if (r) validateDocument(r.document);
    return r;
  }
  commit(intent: Intent) {
    return invoke<Receipt>('mindmap_commit', { request: intent.request, requestHash: intent.requestHash });
  }
  receipt(intent: Intent) {
    return invoke<Receipt | null>('mindmap_receipt', {
      operationId: intent.value.operationId,
      requestHash: intent.requestHash,
    });
  }
  checkpoint(record: Checkpoint) {
    return invoke<void>('mindmap_checkpoint', { record });
  }
  checkpoints() {
    return invoke<Checkpoint[]>('mindmap_checkpoints');
  }
  clearCheckpoint(sessionId: string, generation: number) {
    return invoke<void>('mindmap_clear_checkpoint', { sessionId, generation });
  }
  async view(mapId: string, state?: ViewState) {
    const r = await invoke<unknown>('mindmap_view', {
      mapId,
      state: state ?? null,
      clearRecent: false,
      projectId: null,
    });
    return r === null ? null : viewSchema.parse(r);
  }
  clearRecent(projectId: string | null) {
    return invoke<void>('mindmap_view', { mapId: '', state: null, clearRecent: true, projectId }).then(() => undefined);
  }
}
