import type { BoardCheckpoint, BoardIntent, BoardReceipt, BoardRecord, BoardTask, WhiteboardRepository } from '../whiteboard/repository';
import { validateWhiteboard } from '../whiteboard/domain';
/** Synthetic browser/test port. Production always uses the native repository. */
export class MemoryWhiteboards implements WhiteboardRepository {
  records = new Map<string, BoardRecord>(); receipts = new Map<string, BoardReceipt>(); journal = new Map<string, BoardCheckpoint>(); tasks = new Map<string, BoardTask>();
  loseReply = false; rejectCommit = false; failCheckpoint = false;
  async list(projectId: string | null, trash: boolean, offset: number) {
    const list = [...this.records.values()].filter(r => r.document.projectId === projectId && !!r.deletedAt === trash).map(r => ({ id: r.document.id, title: r.document.title, projectId, revision: r.revision, deletedAt: r.deletedAt, updatedAt: new Date().toISOString() }));
    return { items: list.slice(offset, offset + 40), more: list.length > offset + 40 };
  }
  async load(id: string) { return structuredClone(this.records.get(id) ?? null); }
  async receipt(intent: BoardIntent) { const r = this.receipts.get(intent.value.operationId); if (r && r.requestHash !== intent.requestHash) throw Error('operation_reused'); return structuredClone(r ?? null); }
  async commit(intent: BoardIntent) {
    const prior = await this.receipt(intent); if (prior) return prior;
    if (this.rejectCommit) throw Error('conflict');
    const r = intent.value, document = validateWhiteboard(r.snapshot), old = this.records.get(r.documentId);
    if ((old?.revision ?? 0) !== r.expectedRevision) throw Error('conflict');
    const deletedAt = r.kind === 'trash' ? new Date().toISOString() : null;
    const receipt: BoardReceipt = { operationId: r.operationId, requestHash: intent.requestHash, documentId: document.id, sessionId: r.sessionId, localVersion: r.localVersion, revision: r.expectedRevision + 1, deletedAt };
    this.records.set(document.id, structuredClone({ document, revision: receipt.revision, deletedAt })); this.receipts.set(r.operationId, receipt);
    if (this.loseReply) { this.loseReply = false; throw Error('reply_lost'); } return receipt;
  }
  async checkpoint(record: BoardCheckpoint, effectTask?: BoardTask) { if (this.failCheckpoint) throw Error('disk_full'); if ((this.journal.get(record.sessionId)?.generation ?? -1) < record.generation) this.journal.set(record.sessionId, structuredClone(record)); if (effectTask) this.tasks.set(effectTask.operationId, structuredClone(effectTask)); }
  async checkpoints() { return structuredClone([...this.journal.values()]); }
  async clearCheckpoint(sessionId: string, generation: number) { if ((this.journal.get(sessionId)?.generation ?? 0) <= generation) this.journal.delete(sessionId); }
  async task(id: string, value?: BoardTask) { if (value) this.tasks.set(id, structuredClone(value)); return structuredClone(this.tasks.get(id) ?? null); }
  async attach() {}
}
