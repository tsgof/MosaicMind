import type { MindmapRepository, Checkpoint, Intent, Receipt, VersionSnapshot } from '../mindmap/repository';
import type { MapRecord } from '../mindmap/domain';

/** Synthetic domain port; real native transaction tests remain required. */
export class MemoryMindmaps implements MindmapRepository {
  records = new Map<string, MapRecord>();
  receipts = new Map<string, Receipt>();
  checkpointsBySession = new Map<string, Checkpoint>();
  lose = false;
  async list(projectId: string | null, query: string, _trash: boolean, offset: number) {
    const all = [...this.records.values()].filter(r => r.document.projectId === projectId && !r.deletedAt && r.document.title.includes(query));
    return { items: all.slice(offset, offset + 50).map(r => ({ id: r.document.id, title: r.document.title, revision: r.revision, updatedAt: r.updatedAt, deletedAt: r.deletedAt })), more: all.length > offset + 50 };
  }
  async load(id: string) { return structuredClone(this.records.get(id) ?? null); }
  async receipt(i: Intent) {
    const r = this.receipts.get(i.value.operationId);
    if (r && r.requestHash !== i.requestHash) throw Error('operation_mismatch');
    return structuredClone(r ?? null);
  }
  async commit(i: Intent) {
    const prior = await this.receipt(i); if (prior) return prior;
    const r = i.value;
    if ((this.records.get(r.mapId)?.revision ?? 0) !== r.expectedRevision) throw Error('version_conflict');
    const receipt: Receipt = { operationId: r.operationId, requestHash: i.requestHash, mapId: r.mapId, revision: r.expectedRevision + 1, localVersion: r.localVersion, updatedAt: new Date().toISOString(), deletedAt: null };
    this.records.set(r.mapId, { document: structuredClone(r.snapshot), revision: receipt.revision, deletedAt: null, createdAt: receipt.updatedAt, updatedAt: receipt.updatedAt });
    this.receipts.set(r.operationId, receipt);
    if (this.lose) { this.lose = false; throw Error('lost response'); }
    return receipt;
  }
  async checkpoint(c: Checkpoint) { this.checkpointsBySession.set(c.sessionId, structuredClone(c)); }
  async checkpoints() { return structuredClone([...this.checkpointsBySession.values()]); }
  async clearCheckpoint(id: string, generation: number) { if ((this.checkpointsBySession.get(id)?.generation ?? Infinity) <= generation) this.checkpointsBySession.delete(id); }
  async versions(id: string) { return { mapId: id, currentRevision: this.records.get(id)?.revision ?? 0, items: [] }; }
  async version(): Promise<VersionSnapshot> { throw Error('not found'); }
  async view() { return null; }
  async clearRecent() {}
}
