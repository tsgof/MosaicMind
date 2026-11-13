import type { DraftPort, DraftRecord } from '../domain/draftRecovery';

// This models the native port boundary for orchestration tests. File publication and corruption
// are independently exercised by Rust tests and the real Release crash runner.
export class MemoryDrafts implements DraftPort {
  readonly records = new Map<string, DraftRecord>();
  readonly writes: DraftRecord[] = [];
  failWrite = false;
  failRead = false;
  failDiscard = false;
  afterPublish = false;
  afterBodyWrite = async (): Promise<void> => undefined;
  async list() {
    if (this.failRead) throw new Error('Journal unavailable');
    return { records: structuredClone([...this.records.values()]), diagnostics: [] };
  }
  async write(record: DraftRecord) {
    if (this.failWrite) throw new Error('Checkpoint write failure');
    const old = this.records.get(record.sessionId);
    if (old && old.generation > record.generation) throw new Error('Stale generation');
    this.records.set(record.sessionId, structuredClone(record)); this.writes.push(structuredClone(record));
    if (this.afterPublish) throw new Error('Published but response lost');
  }
  async discard(sessionId: string, generation: number) {
    if (this.failDiscard) throw new Error('Cleanup failure');
    const old = this.records.get(sessionId);
    if (old && (old.generation !== generation || old.pending)) throw new Error('Still pending or newer');
    this.records.delete(sessionId);
  }
}
