import type { OperationRecord, OperationRepository } from '../application/operationRepository';

/** Test counterpart; production uses SqlOperationRepository without a memory fallback. */
export class MemoryOperations implements OperationRepository {
  async profile() { return null; }
  async profiles() { return []; }
  async rememberPrincipal() {}
  async capacity() { return { active: this.records.size, archived: 0, metadataBytes: 0, recoveryCount: 0, recoveryBytes: 0, activeLimit: 4096 as const, recoveryLimit: 256 as const, recoveryByteLimit: 8388608 as const }; }
  async maintain() { return 0; }
  records = new Map<string, OperationRecord>();
  async get(id: string) { return structuredClone(this.records.get(id) ?? null); }
  async claim(record: OperationRecord) {
    if (!this.records.has(record.operationId)) this.records.set(record.operationId, structuredClone(record));
    return structuredClone(this.records.get(record.operationId)!);
  }
  async put(record: OperationRecord) { this.records.set(record.operationId, structuredClone(record)); }
  async list(principalId: string, projectId: string | null, after: string | null, objects: readonly string[] | 'all' = 'all') {
    return structuredClone([...this.records.values()].filter(r => r.principalId === principalId && r.projectId === projectId &&
      (objects === 'all' || r.noteId && objects.includes(r.noteId) && (!r.result?.noteId || objects.includes(r.result.noteId))) &&
      (!after || r.operationId > after)).sort((a, b) => a.operationId.localeCompare(b.operationId)).slice(0, 50));
  }
  async principals() { return [...new Set([...this.records.values()].map(r => r.principalId))]; }
}
