import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDraftRecovery } from './draftRecovery';
import { DocumentSession } from '../editor/documentSession';
import type { NoteRepository } from '../repositories/noteRepository';
import type { Note } from '../domain/notes';
import { markdownContent } from '../domain/noteContent';
import { MemoryDrafts } from '../test/memoryDrafts';

afterEach(() => vi.useRealTimers());
function setup() {
  const note: Note = { id: crypto.randomUUID(), title: '', content: markdownContent(), plainText: '', excerpt: '', createdAt: '2026-10-17T00:00:00Z', updatedAt: '2026-10-17T00:00:00Z', deletedAt: null, revision: 1 };
  const port = new MemoryDrafts(), session = new DocumentSession(note);
  const repository = { find: vi.fn(async () => note), inspectSave: vi.fn(async () => null), save: vi.fn() } as unknown as NoteRepository;
  const recovery = createDraftRecovery(repository, port); recovery.track(session, note);
  const edit = (source: string) => { session.apply({ title: '', content: markdownContent(source) }); recovery.changed(session); };
  return { note, port, session, repository, recovery, edit };
}
describe('T10 checkpoint scheduling and durable record decisions', () => {
  it('does not leave a recovery record when closing an untouched or fully saved session', async () => {
    const c = setup();
    expect(await c.recovery.flush()).toBe(true);
    expect(c.port.records.size).toBe(0);

    c.edit('written');
    const intent = c.session.capture();
    const receipt = { ...c.note, ...intent.draft, revision: 2 };
    await c.recovery.beforeSubmit(c.session, intent);
    await c.recovery.confirmed(c.session, intent, receipt);
    c.session.confirm(intent, receipt);
    expect(c.port.records.size).toBe(0);
    expect(await c.recovery.flush()).toBe(true);
    expect(c.port.records.size).toBe(0);
    c.recovery.dispose();
  });
  it('reclaims only old first-generation checkpoints that contain the exact saved body and no edits', async () => {
    const c = setup();
    const legacy = { schemaVersion: 1 as const, sessionId: crypto.randomUUID(), noteId: c.note.id,
      createdAt: c.note.createdAt, projectId: null, generation: 1, baseRevision: c.note.revision,
      localVersion: 0, committedVersion: 0, draft: c.session.draft, pending: null,
      updatedAt: 1, ignored: false, supersedes: null };
    const guard = [
      { ...legacy, sessionId: c.session.sessionId },
      { ...legacy, sessionId: crypto.randomUUID(), draft: { ...legacy.draft, content: markdownContent('different source') } },
      { ...legacy, sessionId: crypto.randomUUID(), createdAt: '2026-10-18T00:00:00Z' },
      { ...legacy, sessionId: crypto.randomUUID(), localVersion: 1 },
      { ...legacy, sessionId: crypto.randomUUID(), generation: 2 },
      { ...legacy, sessionId: crypto.randomUUID(), ignored: true },
      { ...legacy, sessionId: crypto.randomUUID(), supersedes: crypto.randomUUID() },
    ];
    for (const record of [legacy, ...guard]) await c.port.write(record);
    c.port.failRead = true;
    await c.recovery.store.getState().scan();
    expect(c.port.records.has(legacy.sessionId)).toBe(true);
    c.port.failRead = false;
    c.port.failDiscard = true;
    await c.recovery.store.getState().scan();
    expect(c.recovery.store.getState().entries.find(e => e.record.sessionId === legacy.sessionId)?.state).toBe('committed');
    c.port.failDiscard = false;
    await c.recovery.store.getState().scan();
    expect([...c.port.records.keys()]).toEqual(guard.map(record => record.sessionId));
    c.recovery.dispose();
  });
  it('leaves a journal pending when a purported original receipt contains another body or BOM', async () => {
    const c = setup(); c.edit('exact\r\n');
    const intent = c.session.capture(); await c.recovery.beforeSubmit(c.session, intent);
    const before = structuredClone(c.port.records.get(c.session.sessionId)); c.recovery.track(null, null);
    const wrong = { ...c.note, ...intent.draft, revision: 2, content: { ...markdownContent('exact\r\n'), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } } };
    vi.mocked(c.repository.inspectSave).mockResolvedValue(wrong);
    await c.recovery.store.getState().scan();
    expect(c.recovery.store.getState().entries[0]!.state).toBe('unknown');
    expect(c.port.records.get(c.session.sessionId)).toEqual(before);
    expect(c.repository.save).not.toHaveBeenCalled(); c.recovery.dispose();
  });
  it('keeps periodic slow I/O bounded and publishes the newest draft without delaying the first checkpoint', async () => {
    vi.useFakeTimers(); const c = setup(), native = c.port.write.bind(c.port);
    let unblock!: () => void;
    const write = vi.spyOn(c.port, 'write').mockImplementationOnce(async record => { await new Promise<void>(resolve => { unblock = resolve; }); await native(record); });
    c.edit('first'); await vi.advanceTimersByTimeAsync(750); expect(write).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 12; i++) { c.edit('latest ' + i); await vi.advanceTimersByTimeAsync(750); }
    expect(write).toHaveBeenCalledTimes(1); expect(c.recovery.store.getState().checkpoint).toBe('pending');
    unblock(); await vi.advanceTimersByTimeAsync(0);
    expect(write).toHaveBeenCalledTimes(2); expect(c.port.writes.at(-1)?.draft.content).toEqual(markdownContent('latest 11'));
    expect(c.recovery.store.getState().checkpointVersion).toBe(c.session.localVersion); c.recovery.dispose();
  });
  it('coalesces continuous input into a 750ms checkpoint without deferring indefinitely', async () => {
    vi.useFakeTimers(); const c = setup();
    c.edit('one'); await vi.advanceTimersByTimeAsync(300); c.edit('two'); await vi.advanceTimersByTimeAsync(300); c.edit('三 🧩\r\n');
    expect(c.port.writes).toHaveLength(0); await vi.advanceTimersByTimeAsync(150);
    expect(c.port.writes).toHaveLength(1); expect(c.port.writes[0]!.draft.content).toEqual(markdownContent('三 🧩\r\n'));
    c.edit('four'); await vi.advanceTimersByTimeAsync(750); expect(c.port.writes).toHaveLength(2); expect(c.repository.save).not.toHaveBeenCalled(); c.recovery.dispose();
  });
  it('serializes slow publication and does not let an older acknowledgement mark newer input durable', async () => {
    const c = setup(); let first!: () => void, second!: () => void;
    const native = c.port.write.bind(c.port), write = vi.spyOn(c.port, 'write');
    write.mockImplementationOnce(async record => { await new Promise<void>(r => { first = r; }); await native(record); })
      .mockImplementationOnce(async record => { await new Promise<void>(r => { second = r; }); await native(record); });
    c.edit('first'); const one = c.recovery.flush(); await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    c.edit('latest'); const two = c.recovery.flush(); expect(write).toHaveBeenCalledTimes(1); first(); await one;
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2)); expect(c.recovery.store.getState().checkpointVersion).toBeNull();
    second(); expect(await two).toBe(true); expect([...c.port.records.values()][0]!.draft.content).toEqual(markdownContent('latest'));
    expect(c.recovery.store.getState().checkpointVersion).toBe(2); c.recovery.dispose();
  });
  it('ignore is a persistent reversible hint and cleanup failures retain an explainable recovery entry', async () => {
    const c = setup(); c.edit('retained'); await c.recovery.flush(); c.recovery.track(null, null); await c.recovery.store.getState().scan();
    const id = c.session.sessionId; await c.recovery.store.getState().ignore(id);
    expect(c.port.records.get(id)!.ignored).toBe(true); await c.recovery.store.getState().scan(); expect(c.recovery.store.getState().entries[0]!.record.ignored).toBe(true);
    await c.recovery.store.getState().ignore(id); expect(c.port.records.get(id)!.ignored).toBe(false);
    c.port.failDiscard = true; await c.recovery.store.getState().clear(id); expect(c.port.records.has(id)).toBe(true); expect(c.recovery.store.getState().error).toContain('清理未确认');
    c.port.failDiscard = false; await c.recovery.store.getState().clear(id); await c.recovery.store.getState().clear(id); expect(c.port.records.has(id)).toBe(false); c.recovery.dispose();
  });
  it('a failed checkpoint read does not discard records or block subsequent ordinary editing', async () => {
    const c = setup(); c.edit('draft'); await c.recovery.flush(); c.port.failRead = true;
    await c.recovery.store.getState().scan(); expect(c.recovery.store.getState().error).toContain('无法读取');
    c.edit('still editable'); expect(await c.recovery.flush()).toBe(true); expect(c.port.records.size).toBe(1); c.recovery.dispose();
  });
  it('preserves multiple document identities without moving a draft or pending request to another session', async () => {
    const c = setup(); c.edit('first'); await c.recovery.flush();
    const other = { ...c.note, id: crypto.randomUUID() }, session = new DocumentSession(other); c.recovery.track(session, other);
    session.apply({ title: '', content: markdownContent('second') }); c.recovery.changed(session); await c.recovery.flush(); c.recovery.track(null, null);
    vi.mocked(c.repository.find).mockImplementation(async id => id === other.id ? other : c.note);
    await c.recovery.store.getState().scan(); expect(c.recovery.store.getState().entries).toHaveLength(2);
    expect(new Set([...c.port.records.values()].map(r => r.noteId)).size).toBe(2); c.recovery.dispose();
  });
});
