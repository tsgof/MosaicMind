import { afterEach, describe, expect, it, vi } from 'vitest';
import { MindmapWorkspace } from './workspace';
import { makeIntent, type Checkpoint, type Intent, type MindmapRepository, type Receipt } from './repository';
import type { MapRecord } from './domain';
class MemoryRepository implements MindmapRepository {
  records = new Map<string, MapRecord>();
  receipts = new Map<string, Receipt>();
  drafts = new Map<string, Checkpoint>();
  calls: Intent[] = [];
  lose = false;
  fail = false;
  block: (() => Promise<void>) | null = null;
  async list() {
    return { items: [], more: false };
  }
  async load(id: string) {
    return structuredClone(this.records.get(id) ?? null);
  }
  async commit(i: Intent) {
    this.calls.push(structuredClone(i));
    if (this.fail) throw Error('offline');
    if (this.block) await this.block();
    const old = this.receipts.get(i.value.operationId);
    if (old) {
      if (old.requestHash !== i.requestHash) throw Error('identity');
      return old;
    }
    const r = i.value,
      current = this.records.get(r.mapId);
    if ((current?.revision ?? 0) !== r.expectedRevision) throw Error('conflict');
    const receipt: Receipt = {
      operationId: r.operationId,
      requestHash: i.requestHash,
      mapId: r.mapId,
      revision: r.expectedRevision + 1,
      localVersion: r.localVersion,
      deletedAt: r.kind === 'trash' ? 'deleted' : null,
      updatedAt: 'now',
    };
    this.records.set(r.mapId, {
      document: structuredClone(r.snapshot),
      revision: receipt.revision,
      deletedAt: receipt.deletedAt,
      createdAt: 'now',
      updatedAt: 'now',
    });
    this.receipts.set(r.operationId, receipt);
    if (this.lose) {
      this.lose = false;
      throw Error('lost response');
    }
    return receipt;
  }
  async receipt(i: Intent) {
    const r = this.receipts.get(i.value.operationId);
    if (r && r.requestHash !== i.requestHash) throw Error('identity');
    return r ?? null;
  }
  async checkpoint(c: Checkpoint) {
    const old = this.drafts.get(c.sessionId);
    if (!old || old.generation <= c.generation) this.drafts.set(c.sessionId, structuredClone(c));
  }
  async checkpoints() {
    return [...this.drafts.values()].map((c) => structuredClone(c));
  }
  async clearCheckpoint(id: string, generation: number) {
    if ((this.drafts.get(id)?.generation ?? Infinity) <= generation) this.drafts.delete(id);
  }
  async view() {
    return null;
  }
  async clearRecent() {}
}
const created: MindmapWorkspace[] = [];
function setup(r = new MemoryRepository()) {
  const w = new MindmapWorkspace(r);
  created.push(w);
  return { w, r };
}
afterEach(() => {
  created.forEach((w) => w.dispose());
  created.length = 0;
  vi.useRealTimers();
});
describe('mindmap fixed-intent sessions', () => {
  it('retains new edits while an immutable save is in flight', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    let release!: () => void;
    r.block = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    w.command({ type: 'document', patch: { title: 'fixed' } });
    const saving = w.save();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    w.command({ type: 'document', patch: { title: 'newer' } });
    release();
    expect(await saving).toBe(false);
    expect(w.get()!.document.title).toBe('newer');
    expect(w.get()!.baseline.title).toBe('fixed');
    expect(w.get()!.phase).toBe('dirty');
    expect(r.records.get(id)!.document.title).toBe('fixed');
    r.block = null;
    expect(await w.save()).toBe(true);
    expect(r.records.get(id)!.document.title).toBe('newer');
  });
  it('reconciles a lost commit response using the original receipt without duplicate writes', async () => {
    const { w, r } = setup();
    await w.create(null);
    w.command({ type: 'document', patch: { title: 'lost' } });
    r.lose = true;
    expect(await w.save()).toBe(false);
    const intent = w.get()!.pending!;
    expect(w.get()!.phase).toBe('unknown');
    w.command({ type: 'document', patch: { title: 'later' } });
    await w.save();
    expect(w.get()!.revision).toBe(2);
    expect(w.get()!.document.title).toBe('later');
    expect(w.get()!.baseline.title).toBe('lost');
    expect(r.calls.filter((c) => c.value.operationId === intent.value.operationId)).toHaveLength(1);
    expect(await w.save()).toBe(true);
    expect(w.get()!.revision).toBe(3);
  });
  it('retries the byte-identical request when receipt is absent', async () => {
    const { w, r } = setup();
    await w.create(null);
    w.command({ type: 'document', patch: { title: 'retry' } });
    r.fail = true;
    await w.save();
    const fixed = w.get()!.pending!;
    r.fail = false;
    await w.save();
    expect(r.calls.at(-1)).toEqual(fixed);
  });
  it('keeps original revision in conflicts and allows safe independent copies', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    r.records.get(id)!.revision = 7;
    w.command({ type: 'document', patch: { title: 'local' } });
    expect(await w.save()).toBe(false);
    expect(w.get()!.phase).toBe('conflict');
    expect(w.get()!.revision).toBe(1);
    await w.recover(id, true);
    expect(w.get()!.document.id).not.toBe(id);
    expect(w.get()!.document.title).toContain('local');
    expect(r.records.get(id)!.revision).toBe(7);
  });
  it('checkpoints unconfirmed topic input, recovers behind hold, and restores deleted source as copy', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!,
      root = w.get()!.document.rootId;
    w.beginEdit(root);
    w.input('候选之后尚未确认的文字');
    await w.checkpoint(id);
    w.dispose();
    const next = setup(r).w;
    await next.initialize();
    expect(next.get(id)!.phase).toBe('recoveryHold');
    expect(next.get(id)!.edit!.text).toContain('尚未确认');
    expect(r.calls).toHaveLength(1);
    r.records.get(id)!.deletedAt = 'deleted';
    await next.recover(id, false);
    expect(next.get(id)!.phase).toBe('recoveryHold');
    await next.recover(id, true);
    expect(next.get()!.document.topics[0]!.text).toContain('尚未确认');
    expect(r.records.get(id)!.deletedAt).toBe('deleted');
  });
  it('isolates map history, viewport and selection across fast switches', async () => {
    const { w } = setup();
    const a = (await w.create(null))!;
    w.command({ type: 'document', patch: { title: 'A' } });
    w.view({ viewport: { x: 12, y: 34, zoom: 0.7 } });
    w.select([w.get()!.document.rootId]);
    const b = (await w.create(null))!;
    w.command({ type: 'document', patch: { title: 'B' } });
    await w.open(a);
    expect(w.get()!.document.title).toBe('A');
    expect(w.get()!.view.viewport.zoom).toBe(0.7);
    w.history(false);
    expect(w.get()!.document.title).toBe('未命名导图');
    await w.open(b);
    expect(w.get()!.document.title).toBe('B');
    expect(w.get()!.history).toHaveLength(1);
  });
  it('flushes all maps even when one conflicts and checkpoints genuine active composition', async () => {
    const { w, r } = setup();
    const a = (await w.create(null))!;
    w.command({ type: 'document', patch: { title: 'A' } });
    r.records.get(a)!.revision = 9;
    const b = (await w.create(null))!;
    w.command({ type: 'document', patch: { title: 'B' } });
    expect(await w.flush()).toBe(false);
    expect(r.records.get(b)!.document.title).toBe('B');
    expect(w.get(a)!.phase).toBe('conflict');
    w.beginEdit(w.get()!.document.rootId);
    w.input('未完成候选');
    w.composition(true);
    expect(await w.flush()).toBe(false);
    expect([...r.drafts.values()].some((c) => c.edit?.text === '未完成候选')).toBe(true);
  });
  it('checks persisted intent identity at startup', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    w.command({ type: 'document', patch: { title: 'intent' } });
    r.fail = true;
    await w.save();
    const c = [...r.drafts.values()][0]!;
    c.pending!.request += ' ';
    const next = setup(r).w;
    await expect(next.initialize()).rejects.toThrow(/身份|哈希/);
    expect(w.get(id)!.pending).not.toBeNull();
  });
  it('recovers the byte-identical original request after native JSON key reordering', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    w.command({ type: 'document', patch: { title: 'persisted' } });
    r.lose = true;
    await w.save();
    const draft = [...r.drafts.values()][0]!;
    const original = draft.pending!.request;
    draft.pending!.value = JSON.parse(
      JSON.stringify(draft.pending!.value, (_key, value) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
          : value,
      ),
    );
    const next = setup(r).w;
    await next.initialize();
    expect(next.get(id)).toBeUndefined();
    expect(r.drafts.size).toBe(0);
    expect(r.calls.at(-1)!.request).toBe(original);
  });
  it('creates and recycles with durable original operation identities', async () => {
    const { w, r } = setup();
    r.lose = true;
    const id = (await w.create(null))!;
    expect(w.get()!.phase).toBe('unknown');
    const fixed = w.get()!.pending!;
    await w.save();
    expect(r.calls.filter((i) => i.value.operationId === fixed.value.operationId)).toHaveLength(1);
    expect(await w.recycle(id, 1)).toBe(true);
    expect(w.get()!.deletedAt).toBe('deleted');
    expect(await w.recycle(id, 2, true)).toBe(true);
    expect(w.get()!.deletedAt).toBeNull();
  });
  it('reuses a safe recovery copy after its successful commit response is lost', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    r.records.get(id)!.revision = 7;
    w.command({ type: 'document', patch: { title: 'recovery source' } });
    await w.save();
    r.lose = true;
    await w.recover(id, true);
    const target = w.get()!.document.id;
    expect(w.get()!.phase).toBe('unknown');
    expect(w.get(target)!.recoveryOf).toBe(w.get(id)!.sessionId);
    await w.recover(id, true);
    expect(r.records.size).toBe(2);
    expect(w.get()!.document.id).toBe(target);
    expect(w.get(id)).toBeUndefined();
    expect(w.get()!.phase).toBe('saved');
    expect(r.drafts.size).toBe(0);
  });
  it('reconciles a recovery-copy receipt after restart before releasing the original checkpoint', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    r.records.get(id)!.revision = 4;
    w.command({ type: 'document', patch: { title: 'recover on restart' } });
    await w.save();
    r.lose = true;
    await w.recover(id, true);
    const target = w.get()!.document.id;
    w.dispose();
    const next = setup(r).w;
    await next.initialize();
    expect(r.records.size).toBe(2);
    expect(next.get(id)).toBeUndefined();
    expect(next.get(target)!.phase).toBe('saved');
    expect(r.drafts.size).toBe(0);
  });
  it('framed requests include exact snapshots and expected revision', async () => {
    const { w } = setup();
    await w.create(null);
    const s = w.get()!,
      intent = await makeIntent({
        operationId: 'op',
        mapId: s.document.id,
        sessionId: s.sessionId,
        localVersion: 0,
        expectedRevision: 1,
        kind: 'save',
        snapshot: s.document,
      });
    expect(intent.requestHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.parse(intent.request).snapshot).toEqual(s.document);
  });
});
