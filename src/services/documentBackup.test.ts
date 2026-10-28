import { describe, expect, it, vi } from 'vitest';
import { createDocumentBackup } from './documentBackup';
import type { BackupSummary, DocumentBackupPort, RestoreResult } from '../domain/documentBackup';
import { markdownContent } from '../domain/noteContent';
import { analyzeMarkdown } from './markdownPipeline';
const sample: BackupSummary = { id: crypto.randomUUID(), phase: 'checking', format: 'v2', createdAt: '2026-10-18T12:00:00.000Z', mindmaps: 0, mindmapHistory: 0, backgrounds: 0, notes: 1, history: 1, resources: 0, trash: 0, bytes: 20, records: 2, external: 0, legacy: false, packageHash: 'a'.repeat(64), mapping: { notes: { old: 'new' } }, result: null };
function fixture() {
  const committed = new Map<string, RestoreResult>();
  const port: DocumentBackupPort = {
    begin: vi.fn(async (id: string) => ({ ...sample, id })),
    record: vi.fn(async (_id, index) => ({ raw: JSON.stringify(markdownContent('\uFEFF原文  \r\ne\u0301 🧩\r\n')), key: `notes:${index}`, noteId: sample.id })),
    check: vi.fn(async () => undefined), finish: vi.fn(async id => ({ ...sample, id, phase: 'complete' })),
    confirm: vi.fn(async id => { const r = { id, phase: 'restored', result: { committed: true, notes: 1 } }; committed.set(id, r); return r; }),
    inspect: vi.fn(async () => [...committed.values()]), cancel: vi.fn(async () => undefined), release: vi.fn(async () => undefined),
  };
  const analyze = vi.fn(async (raw: string) => { const c = JSON.parse(raw) as { source: string }; return analyzeMarkdown(c.source).exportTargets!.targets; });
  return { port, analyze, committed, store: createDocumentBackup(port, analyze) };
}
describe('T12 fixed document backup lifecycle', () => {
  it('preflights every exact committed body without writes or implicit confirmation', async () => {
    const { port, store, analyze } = fixture(); await store.getState().start('restore');
    expect(store.getState().phase).toBe('ready'); expect(analyze).toHaveBeenCalledTimes(2); expect(port.confirm).not.toHaveBeenCalled(); expect(port.finish).not.toHaveBeenCalled();
    expect(analyze.mock.calls[0]![0]).toBe(JSON.stringify(markdownContent('\uFEFF原文  \r\ne\u0301 🧩\r\n')));
  });
  it('requires explicit confirmation and suppresses simultaneous duplicate clicks', async () => {
    const { port, store } = fixture(); await store.getState().start('restore'); const id = store.getState().id;
    await Promise.all([store.getState().confirm(), store.getState().confirm()]); expect(port.confirm).toHaveBeenCalledTimes(1); expect(port.confirm).toHaveBeenCalledWith(id);
  });
  it('retains the fixed operation and mapping across a proven rollback and retry', async () => {
    const { port, store } = fixture(); vi.mocked(port.confirm).mockRejectedValueOnce(new Error('transaction rollback'));
    await store.getState().start('restore'); const { id, summary } = store.getState(); await store.getState().confirm(); expect(store.getState().phase).toBe('uncommitted');
    await store.getState().retry(); expect(store.getState().phase).toBe('restored'); expect(store.getState().summary).toBe(summary);
    expect(vi.mocked(port.confirm).mock.calls.map(c => c[0])).toEqual([id, id]); expect(port.begin).toHaveBeenCalledTimes(1);
  });
  it('checks a durable receipt before retrying a lost response', async () => {
    const { port, store, committed } = fixture(); vi.mocked(port.confirm).mockImplementationOnce(async id => { committed.set(id, { id, phase: 'restored', result: { committed: true } }); throw Error('lost response'); });
    await store.getState().start('restore'); await store.getState().confirm(); expect(store.getState().phase).toBe('restored'); await store.getState().retry(); expect(port.confirm).toHaveBeenCalledTimes(1);
  });
  it('keeps an unreadable receipt unknown and blocks close/new identities', async () => {
    const { port, store } = fixture(); vi.mocked(port.confirm).mockRejectedValue(Error('response unavailable')); vi.mocked(port.inspect).mockRejectedValue(Error('receipt unavailable'));
    await store.getState().start('restore'); await store.getState().confirm(); const id = store.getState().id;
    expect(store.getState().phase).toBe('unknown'); expect(await store.getState().flush()).toBe(false); await store.getState().dismiss(); await store.getState().start('restore'); expect(store.getState().id).toBe(id);
    await store.getState().retry(); expect(port.confirm).toHaveBeenCalledTimes(1);
  });
  it('resumes an already confirmed intent after process state is recreated', async () => {
    const { port, analyze } = fixture(); const id = crypto.randomUUID(); vi.mocked(port.inspect).mockResolvedValue([{ id, phase: 'uncommitted' }]);
    const next = createDocumentBackup(port, analyze); await next.getState().inspect(); await next.getState().start('restore'); expect(port.begin).not.toHaveBeenCalled();
    await next.getState().resume(id); expect(port.confirm).toHaveBeenCalledWith(id); expect(next.getState().phase).toBe('restored'); expect(port.begin).not.toHaveBeenCalled();
  });
  it('does not publish an incomplete backup when a body fails codec/AST validation', async () => {
    const { port, store, analyze } = fixture(); analyze.mockRejectedValueOnce(Error('unknown content version'));
    await store.getState().start('create'); expect(store.getState().phase).toBe('failed'); expect(port.finish).not.toHaveBeenCalled();
  });
  it('retries creation with the same snapshot instead of re-reading database tables', async () => {
    const { port, store } = fixture(); vi.mocked(port.finish).mockRejectedValueOnce(Error('write failed'));
    await store.getState().start('create'); const id = store.getState().id; await store.getState().retry();
    expect(port.begin).toHaveBeenCalledTimes(1); expect(port.record).toHaveBeenCalledTimes(2); expect(vi.mocked(port.finish).mock.calls.map(c => c[0])).toEqual([id, id]);
  });
  it('cancels between bounded body reads and never publishes', async () => {
    const { port, store } = fixture(); let resolve!: () => void; const gate = new Promise<void>(r => { resolve = r; });
    vi.mocked(port.record).mockImplementationOnce(async () => { await gate; return { raw: JSON.stringify(markdownContent()), key: 'notes:0', noteId: sample.id }; });
    const pending = store.getState().start('create'); await vi.waitFor(() => expect(port.record).toHaveBeenCalled()); const cancelled = store.getState().cancel(); resolve(); await Promise.all([pending, cancelled]);
    expect(store.getState().phase).toBe('cancelled'); expect(port.finish).not.toHaveBeenCalled(); expect(port.confirm).not.toHaveBeenCalled();
  });
  it('reports a mismatching commit response as unconfirmed until original receipt is checked', async () => {
    const { port, store } = fixture(); vi.mocked(port.confirm).mockResolvedValueOnce({ id: crypto.randomUUID(), phase: 'restored', result: { committed: true } });
    await store.getState().start('restore'); await store.getState().confirm(); expect(store.getState().phase).toBe('uncommitted'); expect(store.getState().error).toMatch(/回执/);
  });
  it('does not claim selector cancellation created a backup', async () => {
    const { port, store } = fixture(); vi.mocked(port.begin).mockResolvedValueOnce(null); await store.getState().start('restore'); expect(store.getState().phase).toBe('cancelled'); expect(port.record).not.toHaveBeenCalled();
  });
  it('a cancellation racing the irreversible boundary still reports the committed receipt', async () => {
    const { port, store, committed } = fixture(); let finish!: () => void;
    vi.mocked(port.confirm).mockImplementationOnce(async id => {
      await new Promise<void>(resolve => { finish = resolve; });
      const result = { id, phase: 'restored', result: { committed: true } }; committed.set(id, result); return result;
    });
    await store.getState().start('restore'); const confirmation = store.getState().confirm();
    const cancellation = store.getState().cancel(); finish(); await Promise.all([confirmation, cancellation]);
    expect(store.getState().phase).toBe('restored'); expect(await store.getState().flush()).toBe(true);
  });
});
