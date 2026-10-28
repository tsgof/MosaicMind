import { relationVisibility } from './relationships';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MindmapClipboard } from './clipboard';
import { structureMove, outlineNavigation } from './keyboard';
import { MindmapWorkspace } from './workspace';
import { createMindmapVersionHistoryTools } from './versionHistoryTools';
import { makeIntent, type Checkpoint, type Intent, type MindmapRepository, type Receipt, type VersionList, type VersionSnapshot } from './repository';
import { newDocument, previewMove, type MapRecord } from './domain';
class MemoryRepository implements MindmapRepository {
  async versions(id: string): Promise<VersionList> { return { mapId: id, currentRevision: this.records.get(id)?.revision ?? 0, items: [] }; }
  async version(): Promise<VersionSnapshot> { throw Error('not found'); }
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
describe('saved map version history', () => {
  async function fixture() {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    const original = structuredClone(w.get()!.document);
    w.command({ type: 'document', patch: { title: 'later' } });
    await w.save();
    vi.spyOn(r, 'versions').mockResolvedValue({ mapId: id, currentRevision: 2, items: [{ revision: 1, title: original.title, createdAt: 'then' }] });
    vi.spyOn(r, 'version').mockResolvedValue({ mapId: id, currentRevision: 2, revision: 1, createdAt: 'then', document: original });
    await w.versions.open(); await w.versions.preview(1);
    return { w, r, id, original };
  }
  it('MCP discovery, scoped authorization, explicit human confirmation and UI consistency', async () => {
    const { w, id } = await fixture();
    const tools = createMindmapVersionHistoryTools(w, () => [id]);
    expect((await tools.handle('tools/list')).tools?.[0]?.inputSchema).toBeTruthy();
    expect((await tools.run({ action: 'preview', mapId: 'other', revision: 1 })).error?.code).toBe('permission_denied');
    expect((await tools.run({ action: 'preview', mapId: id, revision: -1 })).error?.code).toBe('invalid_arguments');
    const p = (await tools.run({ action: 'status', mapId: id })).preview!;
    const pending = await tools.run({ action: 'request_restore', mapId: id, previewToken: p.token });
    expect(pending.error?.code).toBe('confirmation_required');
    expect((await tools.run({ action: 'confirm', mapId: id, confirmationToken: pending.confirmationToken })).error?.code).toBe('confirmation_required');
    const allowed = createMindmapVersionHistoryTools(w, () => [id], (token) => token === pending.confirmationToken);
    expect((await allowed.run({ action: 'confirm', mapId: id, confirmationToken: pending.confirmationToken })).error).toBeNull();
    expect(w.get()!.revision).toBe(3);
    expect((await allowed.run({ action: 'retry', mapId: id })).error?.code).toBe('unavailable');
    const hidden = createMindmapVersionHistoryTools(w, () => []);
    expect((await hidden.run({ action: 'status', mapId: id })).preview).toBeNull();
  });
  it('browses dirty unconfirmed text without changing document, selection, undo or edit', async () => {
    const { w } = await fixture();
    w.beginEdit(w.get()!.document.rootId); w.input('未确认');
    const before = w.get()!;
    await w.versions.preview(1);
    expect(w.get()).toBe(before);
    expect(w.versions.restoreBlock()).not.toBeNull();
    w.versions.close(); expect(w.get()).toBe(before);
  });
  it.each(['dirty', 'saving', 'unknown', 'conflict', 'recoveryHold', 'error'] as const)('blocks restore in %s', async (phase) => {
    const { w, r } = await fixture();
    w.store.setState((st) => ({ sessions: { ...st.sessions, [st.activeId!]: { ...w.get()!, phase } } }));
    const count = r.calls.length;
    expect(w.versions.requestRestore(w.versions.store.getState().preview!.token)).toBeNull();
    expect(r.calls.length).toBe(count);
  });
  it('requires original preview consent, creates a new revision and supports undo and reopen', async () => {
    const { w, r, id, original } = await fixture();
    const p = w.versions.store.getState().preview!;
    expect(await w.versions.confirm('invented')).toBe(false);
    const confirmation = w.versions.requestRestore(p.token)!;
    expect(await w.versions.confirm(confirmation)).toBe(true);
    expect(w.get()!.revision).toBe(3);
    expect(w.get()!.document).toEqual(original);
    expect(r.calls.at(-1)!.value).toMatchObject({ kind: 'history', sourceRevision: 1, expectedRevision: 2 });
    await w.close(); await w.open(id);
    w.history(false); expect(w.get()!.document.title).toBe('later');
  });
  it('lost receipt retries the exact operation and crash recovery recognizes its receipt', async () => {
    const { w, r, original } = await fixture();
    r.lose = true;
    const c = w.versions.requestRestore(w.versions.store.getState().preview!.token)!;
    expect(await w.versions.confirm(c)).toBe(false);
    const pending = w.get()!.pending!;
    expect(w.get()!.phase).toBe('unknown');
    const recovered = new MindmapWorkspace(r); created.push(recovered);
    await recovered.initialize();
    expect(r.records.get(original.id)!.revision).toBe(3);
    expect(recovered.store.getState().recovered).toEqual([]);
    expect(await w.save()).toBe(true);
    expect(r.calls.filter((i) => i.value.operationId === pending.value.operationId)).toHaveLength(1);
    expect(w.get()!.revision).toBe(3);
  });
  it('an original restore receipt cannot clear text edited after its lost response', async () => {
    const { w, r } = await fixture(); r.lose = true;
    const c = w.versions.requestRestore(w.versions.store.getState().preview!.token)!;
    await w.versions.confirm(c);
    const fixed = w.get()!.pending!;
    w.command({ type: 'document', patch: { title: '恢复后继续输入' } });
    expect(await w.save()).toBe(false);
    expect(w.get()!.document.title).toBe('恢复后继续输入');
    expect(w.get()!.savedVersion).toBe(fixed.value.localVersion);
    expect(w.get()!.version).toBeGreaterThan(w.get()!.savedVersion);
    expect(w.get()!.revision).toBe(3);
    expect(await w.save()).toBe(true);
    expect(w.get()!.revision).toBe(4);
  });
  it('keeps the fixed restore intent through a pre-commit crash and explicit recovery', async () => {
    const { w, r, original } = await fixture(); r.fail = true;
    const c = w.versions.requestRestore(w.versions.store.getState().preview!.token)!;
    await w.versions.confirm(c);
    const pending = w.get()!.pending!; w.dispose(); r.fail = false;
    const recovered = new MindmapWorkspace(r); created.push(recovered); await recovered.initialize();
    expect(recovered.get(original.id)!.phase).toBe('recoveryHold');
    await recovered.recover(original.id, false);
    expect(r.calls.at(-1)!.request).toBe(pending.request);
    expect(recovered.get()!.revision).toBe(3);
  });
  it('cancel ignores late preview delivery and failed reads can retry without touching the draft', async () => {
    const { w, r } = await fixture();
    const original = w.versions.store.getState().preview!;
    const before = w.get()!;
    let resolve!: (value: VersionSnapshot) => void;
    vi.mocked(r.version).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const reading = w.versions.preview(1); w.versions.cancel(); resolve(original); await reading;
    expect(w.versions.store.getState().preview).toBeNull();
    expect(w.versions.store.getState().phase).toBe('idle');
    vi.mocked(r.version).mockRejectedValueOnce(Error('offline'));
    expect(await w.versions.preview(1)).toBe(false);
    expect(w.versions.store.getState().phase).toBe('error');
    expect(await w.versions.preview(1)).toBe(true);
    expect(w.get()).toBe(before);
  });
  it('rejects later local edits, switch-away/back and stale asynchronous reads', async () => {
    const { w, r, id } = await fixture();
    const p = w.versions.store.getState().preview!;
    w.command({ type: 'document', patch: { title: 'new draft' } });
    expect(w.versions.requestRestore(p.token)).toBeNull();
    let resolve!: (v: Awaited<ReturnType<MindmapRepository['version']>>) => void;
    vi.mocked(r.version).mockImplementation(() => new Promise((done) => { resolve = done; }));
    const reading = w.versions.preview(1);
    w.store.setState({ activeId: null }); await w.open(id);
    resolve(p); await reading;
    expect(w.versions.store.getState().open).toBe(false);
    expect(w.versions.store.getState().preview).toBeNull();
  });
  it('does not adopt another writer revision, blocks close and preserves restore draft', async () => {
    const { w, r, id, original } = await fixture();
    r.records.get(id)!.revision = 9;
    const c = w.versions.requestRestore(w.versions.store.getState().preview!.token)!;
    expect(await w.versions.confirm(c)).toBe(false);
    expect(w.get()!.phase).toBe('conflict'); expect(w.get()!.revision).toBe(2);
    expect(w.get()!.document).toEqual(original);
    expect(await w.flush()).toBe(false); expect(w.get()!.pending!.value.expectedRevision).toBe(2);
  });
});
describe('mindmap fixed-intent sessions', () => {
  it('releases closed geometry while preserving the session and undo/redo on reopen', async () => {
    const { w } = setup();
    const id = (await w.create(null))!;
    w.command({ type: 'topics', ids: [w.get()!.document.rootId], patch: { text: '保留历史' } });
    await w.save();
    const history = w.get()!.history;
    w.measurements.set(id, []);
    await w.close();
    expect(w.measurements.has(id)).toBe(false);
    expect(w.get(id)!.history).toBe(history);
    await w.open(id);
    w.history(false);
    expect(w.get()!.document.topics[0]!.text).not.toBe('保留历史');
    w.history(true);
    expect(w.get()!.document.topics[0]!.text).toBe('保留历史');
  });
  it.each(['saved', 'unknown', 'conflict', 'recoveryHold'] as const)(
    'refuses new sessions over the aggregate budget without evicting %s or its history',
    async (phase) => {
      const r = new MemoryRepository(),
        w = new MindmapWorkspace(r, 12000);
      created.push(w);
      const id = (await w.create(null))!;
      w.command({ type: 'topics', ids: [w.get()!.document.rootId], patch: { text: '保护内容' } });
      await w.save();
      const s = { ...w.get()!, phase };
      w.store.setState({ sessions: { [id]: s } });
      const large = newDocument(null);
      large.topics[0]!.text = '长'.repeat(4000);
      r.records.set(large.id, { document: large, revision: 1, deletedAt: null, createdAt: 'now', updatedAt: 'now' });
      await w.open(large.id);
      expect(w.store.getState().error).toContain('内存预算');
      expect(w.get(id)).toBe(s);
      expect(w.get(large.id)).toBeUndefined();
      expect(w.store.getState().activeId).toBe(id);
    },
  );
  it('budget refusal preserves a lost-response intent and retries its original receipt', async () => {
    const r = new MemoryRepository(),
      w = new MindmapWorkspace(r, 12000);
    created.push(w);
    const id = (await w.create(null))!;
    w.command({ type: 'topics', ids: [w.get()!.document.rootId], patch: { text: '回执丢失仍保留' } });
    r.lose = true;
    expect(await w.save()).toBe(false);
    const pending = w.get()!.pending!,
      calls = r.calls.length;
    const large = newDocument(null);
    large.topics[0]!.text = '长'.repeat(4000);
    r.records.set(large.id, { document: large, revision: 1, deletedAt: null, createdAt: 'now', updatedAt: 'now' });
    await w.open(large.id);
    expect(w.get(id)!.pending).toBe(pending);
    expect(w.get(id)!.phase).toBe('unknown');
    expect(await w.save(id)).toBe(true);
    expect(r.calls).toHaveLength(calls);
    expect(w.get(id)!.revision).toBe(pending.value.expectedRevision + 1);
    expect(w.get(id)!.document.topics[0]!.text).toBe('回执丢失仍保留');
  });
  it('hydrates protected checkpoints and permits recovery copies above the admission budget', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    w.beginEdit(w.get()!.document.rootId);
    w.input('已保存检查点中的未确认草稿');
    r.fail = true;
    expect(await w.save()).toBe(false);
    const pending = w.get()!.pending!;
    w.dispose();
    r.fail = false;
    const next = new MindmapWorkspace(r, 1);
    created.push(next);
    await next.initialize();
    expect(next.get(id)!.phase).toBe('recoveryHold');
    expect(next.get(id)!.pending!.request).toBe(pending.request);
    expect(next.retainedBytes()).toBeGreaterThan(next.sessionBudgetBytes);
    r.records.get(id)!.revision = 3;
    await next.recover(id, true);
    expect(next.get()!.document.id).not.toBe(id);
    expect(next.get()!.document.topics[0]!.text).toBe('已保存检查点中的未确认草稿');
    expect(r.records.get(id)!.revision).toBe(3);
    expect(next.get()!.phase).toBe('saved');
  });
  it.each(['unknown', 'conflict', 'recoveryHold'] as const)(
    'commits a snapshot move once while retaining %s and its draft',
    async (phase) => {
      const { w, r } = setup();
      const id = (await w.create(null))!;
      w.command({ type: 'add', parentId: w.get()!.document.rootId });
      w.command({ type: 'add', parentId: w.get()!.document.rootId });
      const s = w.get()!;
      w.store.setState({ sessions: { [id]: { ...s, phase, error: 'retain' } } });
      const snapshot = w.get()!.document,
        history = w.get()!.history.length;
      const command = previewMove(snapshot, [snapshot.topics[1]!.id], snapshot.topics[2]!.id, 'child')!;
      expect(w.moveFromSnapshot(snapshot, command)).toBe(true);
      expect(w.get()!.phase).toBe(phase);
      expect(w.get()!.error).toBe('retain');
      expect(w.get()!.history).toHaveLength(history + 1);
      await w.checkpoint(id);
      expect(r.drafts.get(s.sessionId)!.document).toEqual(w.get()!.document);
      expect(w.moveFromSnapshot(snapshot, command)).toBe(false);
      const current = w.get()!.document;
      w.store.setState({ activeId: null });
      expect(w.moveFromSnapshot(current, command)).toBe(false);
      expect(w.get(id)!.document).toBe(current);
    },
  );
  it('undoes/redoes batch formatting and theme changes atomically and saves/restores the exact style intent', async () => {
    const { w, r } = setup();
    const id = (await w.create(null))!;
    w.command({ type: 'add', parentId: w.get()!.document.rootId });
    const before = w.get()!.document;
    const ids = before.topics.map((t) => t.id);
    w.command({ type: 'format', ids, style: { fontSize: 24, fill: '#123456' }, scope: 'node', replace: true });
    const formatted = w.get()!.document;
    w.history(false);
    expect(w.get()!.document).toEqual(before);
    w.history(true);
    expect(w.get()!.document).toEqual(formatted);
    w.command({ type: 'theme', theme: 'midnight', clearOverrides: true });
    const themed = w.get()!.document;
    w.history(false);
    expect(w.get()!.document).toEqual(formatted);
    w.history(true);
    expect(w.get()!.document).toEqual(themed);
    await w.checkpoint(id);
    expect(r.drafts.get(w.get()!.sessionId)!.document).toEqual(themed);
    expect(await w.save()).toBe(true);
    expect(r.records.get(id)!.document).toEqual(themed);
    const restored = new MindmapWorkspace(r);
    created.push(restored);
    await restored.open(id);
    expect(restored.get()!.document).toEqual(themed);
  });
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

describe('keyboard history and application-local cut', () => {
  async function prepared() {
    const { w, r } = setup();
    await w.create(null);
    w.command({ type: 'add', parentId: w.get()!.document.rootId });
    w.command({ type: 'add', parentId: w.get()!.document.rootId });
    const [root, a, b] = w.get()!.document.topics;
    return { w, r, root: root!, a: a!, b: b! };
  }
  it('marks cut without deleting and moves once at paste with all relationships and IDs preserved', async () => {
    const { w, root, a, b } = await prepared();
    w.command({ type: 'add', parentId: root.id });
    const external = w.get()!.document.topics.at(-1)!;
    w.command({
      type: 'relationship',
      relationship: {
        id: 'cross',
        mapId: root.mapId,
        sourceId: a.id,
        targetId: external.id,
        label: 'preserve',
        direction: 'forward',
        line: 'solid',
        color: '#123456',
      },
    });
    w.select([a.id]);
    const clipboard = new MindmapClipboard(),
      before = w.get()!.document,
      version = w.get()!.version,
      history = w.get()!.history.length;
    expect(clipboard.cut(w.get()!)).toBe(true);
    expect(w.get()!.document).toBe(before);
    expect(w.get()!.version).toBe(version);
    w.select([b.id]);
    expect(clipboard.paste(w, b.id)).toBe(true);
    expect(w.get()!.document.topics.find((t) => t.id === a.id)!.parentId).toBe(b.id);
    expect(w.get()!.document.relationships).toEqual(before.relationships);
    expect(w.get()!.history).toHaveLength(history + 1);
    expect(clipboard.paste(w, b.id)).toBe(false);
    w.history(false);
    expect(w.get()!.document).toEqual(before);
    w.history(true);
    expect(w.get()!.document.topics.find((t) => t.id === a.id)!.parentId).toBe(b.id);
  });
  it('rejects stale/cross-map cuts, roots and cycles while retaining source data', async () => {
    const { w, a, b, root } = await prepared();
    const clipboard = new MindmapClipboard();
    w.select([root.id]);
    expect(clipboard.cut(w.get()!)).toBe(false);
    w.select([a.id]);
    expect(clipboard.cut(w.get()!)).toBe(true);
    expect(clipboard.paste(w, a.id)).toBe(false);
    w.command({ type: 'add', parentId: a.id });
    const child = w.get()!.document.topics.at(-1)!;
    w.select([a.id, child.id]);
    clipboard.cut(w.get()!);
    expect(clipboard.paste(w, child.id)).toBe(false);
    w.command({ type: 'topics', ids: [a.id], patch: { text: 'changed' } });
    expect(clipboard.paste(w, b.id)).toBe(false);
    w.select([a.id]);
    clipboard.cut(w.get()!);
    const original = w.get()!.document;
    await w.create(null);
    expect(clipboard.paste(w, w.get()!.document.rootId)).toBe(false);
    expect(w.get(original.id)!.document).toBe(original);
  });
  it('copies across maps without consuming the copy and validates through the existing paste command', async () => {
    const { w, a } = await prepared();
    const clipboard = new MindmapClipboard();
    clipboard.copy(w.get()!.document, [a.id]);
    await w.create(null);
    const root = w.get()!.document.rootId;
    expect(clipboard.paste(w, root)).toBe(true);
    expect(clipboard.paste(w, root)).toBe(true);
    expect(w.get()!.document.topics).toHaveLength(3);
  });
  it.each(['moveUp', 'moveDown', 'levelUp', 'levelDown'] as const)('%s creates one undo item', async (action) => {
    const { w, root, a, b } = await prepared();
    w.command({ type: 'add', parentId: a.id });
    const child = w.get()!.document.topics.at(-1)!;
    const id = action === 'moveDown' ? a.id : action === 'levelUp' ? child.id : b.id;
    const before = w.get()!.document,
      history = w.get()!.history.length;
    expect(w.command(structureMove(before, [id], action)!)).toBe(true);
    expect(w.get()!.history).toHaveLength(history + 1);
    w.history(false);
    expect(w.get()!.document).toEqual(before);
    expect(w.get()!.document.rootId).toBe(root.id);
  });
  it('committing topic text and adding a sibling with Enter is one undoable gesture', async () => {
    const { w, a } = await prepared();
    const before = w.get()!.document,
      history = w.get()!.history.length;
    w.beginEdit(a.id);
    w.input('confirmed text');
    expect(w.addRelative('sibling', true)).toBe(true);
    expect(w.get()!.history).toHaveLength(history + 1);
    w.finishEdit(false);
    w.history(false);
    expect(w.get()!.document).toEqual(before);
  });
  it('outline folds and selection are view-only, preserve recovery phases and are excluded from checkpoints', async () => {
    const { w, r, root } = await prepared();
    const s = w.get()!,
      before = s.document;
    w.store.setState({ sessions: { [before.id]: { ...s, phase: 'recoveryHold' } } });
    const nav = outlineNavigation(before, [root.id], 'ArrowLeft')!;
    w.navigationFold(nav.fold!.id, nav.fold!.collapsed);
    w.select([nav.id]);
    expect(w.get()!.document).toBe(before);
    expect(w.get()!.version).toBe(s.version);
    expect(w.get()!.history).toEqual(s.history);
    expect(w.get()!.phase).toBe('recoveryHold');
    await w.checkpoint(before.id);
    const checkpoint = r.drafts.get(s.sessionId)!;
    expect(checkpoint.document).toEqual(before);
    expect('navigationCollapsed' in checkpoint).toBe(false);
  });
});

describe('relationship editing session safety', () => {
  async function prepared() {
    const { w, r } = setup();
    await w.create(null);
    for (let i = 0; i < 3; i++) w.command({ type: 'add', parentId: w.get()!.document.rootId });
    const [root, a, b, c] = w.get()!.document.topics;
    const relation = {
      id: 'cross',
      mapId: root!.mapId,
      sourceId: a!.id,
      targetId: b!.id,
      label: 'kept',
      color: '#123456',
      direction: 'both' as const,
      line: 'dashed' as const,
      routing: { kind: 'curve' as const, bend: 120 },
    };
    w.command({ type: 'relationship', relationship: relation });
    return { w, r, root: root!, a: a!, b: b!, c: c!, relation };
  }
  it('previews both ends, cancels without history, rejects invalid connections and commits once with all styles intact', async () => {
    const { w, root, a, c, relation } = await prepared();
    const before = w.get()!.document,
      history = w.get()!.history.length;
    expect(w.startEndpoint(relation.id, 'targetId')).toBe(true);
    for (const invalid of [a.id, root.id, 'missing']) {
      w.previewEndpoint(invalid);
      expect(w.endpointPreview()!.error).toBeTruthy();
      expect(w.commitEndpoint()).toBe(false);
      expect(w.get()!.document).toBe(before);
    }
    w.previewEndpoint(c.id);
    expect(w.endpointPreview()!.relationship.targetId).toBe(c.id);
    w.cancelEndpoint();
    expect(w.get()!.document).toBe(before);
    expect(w.get()!.history).toHaveLength(history);
    w.startEndpoint(relation.id, 'sourceId');
    w.previewEndpoint(c.id);
    const draft = w.endpointDraft()!;
    expect(w.commitEndpoint(draft)).toBe(true);
    expect(w.get()!.document.relationships[0]).toEqual({ ...relation, sourceId: c.id });
    expect(w.get()!.history).toHaveLength(history + 1);
    expect(w.commitEndpoint(draft)).toBe(false);
    w.history(false);
    expect(w.get()!.document).toEqual(before);
    w.history(true);
    expect(w.get()!.document.relationships[0]).toEqual({ ...relation, sourceId: c.id });
  });
  it('rejects stale candidates after content edits, folds, endpoint deletion and switching maps', async () => {
    const { w, a, b, c, relation } = await prepared(),
      mapId = w.get()!.document.id;
    const start = () => {
      w.startEndpoint(relation.id, 'targetId');
      w.previewEndpoint(c.id);
      return w.endpointDraft()!;
    };
    const edited = start();
    w.command({ type: 'topics', ids: [a.id], patch: { text: 'new' } });
    expect(w.commitEndpoint(edited)).toBe(false);
    const folded = start();
    w.navigationFold(a.id, true);
    expect(w.endpointDraft()).toBeNull();
    expect(w.commitEndpoint(folded)).toBe(false);
    const switched = start();
    await w.create(null);
    expect(w.previewEndpoint(a.id, switched)).toBe(false);
    await w.open(mapId);
    expect(w.endpointDraft()).toBeNull();
    expect(w.commitEndpoint(switched)).toBe(false);
    const deleted = start();
    w.command({ type: 'delete', ids: [b.id], promote: false });
    expect(w.get()!.relationId).toBeNull();
    expect(w.get()!.document.relationships).toHaveLength(0);
    expect(w.commitEndpoint(deleted)).toBe(false);
  });
  it('reveals only necessary ancestors without changing saved folds or history, then checkpoints and saves routing exactly', async () => {
    const { w, r, a, b, relation } = await prepared();
    w.command({ type: 'add', parentId: a.id });
    const child = w.get()!.document.topics.at(-1)!;
    w.command({ type: 'add', parentId: child.id });
    const grandchild = w.get()!.document.topics.at(-1)!;
    w.command({ type: 'relationship', relationship: { ...relation, sourceId: grandchild.id } });
    w.command({ type: 'topics', ids: [a.id, child.id, b.id], patch: { collapsed: true } });
    const before = w.get()!.document,
      history = w.get()!.history.length;
    expect(relationVisibility(before).hidden).toHaveLength(1);
    expect(w.revealRelationship(relation.id)).toBe(true);
    expect(w.get()!.document).toBe(before);
    expect(w.get()!.history).toHaveLength(history);
    expect(w.get()!.navigationCollapsed[a.id]).toBe(false);
    expect(w.get()!.navigationCollapsed[child.id]).toBe(false);
    expect(w.get()!.navigationCollapsed[b.id]).toBeUndefined();
    expect(relationVisibility(before, w.get()!.navigationCollapsed).hidden).toHaveLength(0);
    expect(w.get()!.relationId).toBe(relation.id);
    expect(w.get()!.relationReveal?.id).toBe(relation.id);
    w.startEndpoint(relation.id, 'targetId');
    await w.checkpoint(before.id);
    const checkpoint = r.drafts.get(w.get()!.sessionId)!;
    expect('endpointEdit' in checkpoint).toBe(false);
    expect(checkpoint.document).toEqual(before);
    w.cancelEndpoint();
    expect(await w.save()).toBe(true);
    const restored = new MindmapWorkspace(r);
    created.push(restored);
    await restored.open(before.id);
    expect(restored.get()!.document).toEqual(before);
    expect(restored.get()!.endpointEdit).toBeNull();
    expect(restored.get()!.document.relationships[0]!.routing).toEqual({ kind: 'curve', bend: 120 });
    expect(w.revealRelationship('gone')).toBe(false);
  });
});

describe('bounded immutable undo history', () => {
  it('keeps the 32 MiB UTF-16 budget through many Chinese snapshots and supports undo/redo', async () => {
    const { w } = setup();
    const seed = newDocument(null),
      root = seed.topics[0]!;
    for (let i = 0; i < 128; i++)
      seed.topics.push({
        ...root,
        id: `history-fixture-${i}`,
        role: 'topic',
        parentId: seed.rootId,
        order: i,
        text: '中'.repeat(4096),
        style: { ...root.style },
      });
    await w.create(null, seed);
    const id = w.get()!.document.rootId;
    for (let i = 0; i < 36; i++) w.command({ type: 'topics', ids: [id], patch: { text: `第${i}次中文修改` } });
    const s = w.get()!,
      history = s.history;
    expect(history.length).toBeLessThan(36);
    expect(history.length).toBeGreaterThan(1);
    expect(JSON.stringify(history).length * 2).toBeLessThanOrEqual(32 * 1024 * 1024);
    const latest = s.document;
    w.history(false);
    expect(w.get()!.document).toBe(history.at(-1));
    w.history(true);
    expect(w.get()!.document).toBe(latest);
  });
});
