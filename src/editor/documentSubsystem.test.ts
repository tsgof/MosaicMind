import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentSession } from './documentSession';
import { createSaveCoordinator } from './saveCoordinator';
import { createDraftRecovery } from '../services/draftRecovery';
import { MemoryDrafts } from '../test/memoryDrafts';
import { markdownContent } from '../domain/noteContent';
import { historyRestoreSnapshot } from '../domain/documentSnapshot';
import type { Note } from '../domain/notes';
import type { HistoryDetail } from '../domain/noteHistory';
import type { NoteRepository } from '../repositories/noteRepository';

const source = '\ufeff# 原文 🧩\r\né  \r\n```unknown\r\nraw\r\n```';
function note(): Note {
  return { id: crypto.randomUUID(), title: '正文', revision: 1, createdAt: '2026-11-10T00:00:00Z', updatedAt: '',
    deletedAt: null, content: { ...markdownContent(source), textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } }, plainText: source, excerpt: '' };
}
const disposals: (() => void)[] = [];
afterEach(() => { disposals.splice(0).forEach(dispose => dispose()); });
function harness() {
  const original = note(), port = new MemoryDrafts();
  let active = new DocumentSession(original);
  const initial = active;
  const save = vi.fn<NoteRepository['save']>(async (_id, draft, revision) => ({ ...original, ...draft, revision: revision + 1 }));
  const repository = { save, find: vi.fn(async () => original), inspectSave: vi.fn(async () => null) } as unknown as NoteRepository;
  const recovery = createDraftRecovery(repository, port);
  recovery.track(active, original);
  const committed = vi.fn(), failed = vi.fn();
  const coordinator = createSaveCoordinator(repository, { session: () => active, invalid: () => active.composing,
    status: vi.fn(), committed, failed, refreshed: vi.fn(), recovery }, 60000);
  disposals.push(() => { coordinator.cancel(); recovery.dispose(); });
  const edit = (text: string) => { active.apply({ ...active.draft, content: { ...markdownContent(text), textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } } }); recovery.changed(active); };
  return { original, initial, port, recovery, coordinator, save, committed, failed, edit,
    replace() { active = new DocumentSession(note()); recovery.track(active, { ...original, id: active.noteId }); coordinator.reset(); return active; } };
}

describe('Markdown source, session, save, recovery and history boundary', () => {
  it('captures a deeply immutable original source snapshot without retaining mutable draft envelopes', () => {
    const session = new DocumentSession(note()); session.apply(session.draft);
    const captured = session.capture();
    expect(captured.draft.content).toMatchObject({ source, textFormat: { bom: true, eol: 'crlf' } });
    expect(Object.isFrozen(captured)).toBe(true);
    expect(Object.isFrozen(captured.draft.content)).toBe(true);
    expect(Object.isFrozen(captured.draft.content.format === 'markdown' && captured.draft.content.textFormat)).toBe(true);
    session.apply({ ...session.draft, content: markdownContent('later') });
    expect(captured.draft.content).toMatchObject({ source });
    expect(session.localVersion).toBe(2); expect(session.committedVersion).toBe(0);
  });

  it.each(['content', 'revision', 'identity', 'metadata'] as const)('retains pending intent and draft on a mismatched %s receipt, then retries the exact request', async field => {
    const h = harness(); h.edit(source + '\r\n更改');
    const normal = h.save.getMockImplementation()!;
    h.save.mockImplementationOnce(async (...args) => {
      const receipt = await normal(...args);
      if (field === 'content') receipt.content = markdownContent('other writer');
      else if (field === 'revision') receipt.revision++;
      else if (field === 'identity') receipt.createdAt = 'different incarnation';
      else receipt.content = { ...markdownContent(source + '\r\n更改'), textFormat: { encoding: 'utf-8', bom: false, eol: 'crlf' } };
      return receipt;
    });
    expect(await h.coordinator.flush()).toBe(false);
    const pending = h.port.records.get(h.initial.sessionId)!.pending!;
    expect(pending.draft.content).toMatchObject({ source: source + '\r\n更改', textFormat: { bom: true } });
    expect(h.initial.baseRevision).toBe(1); expect(h.initial.committedVersion).toBe(0); expect(h.committed).not.toHaveBeenCalled();
    expect(await h.coordinator.flush()).toBe(true);
    expect(h.save.mock.calls[1]).toEqual(h.save.mock.calls[0]);
    expect(h.initial.baseRevision).toBe(2); expect(h.initial.committedVersion).toBe(1);
  });

  it('does not clear later input when the original receipt waits for checkpoint acknowledgement', async () => {
    const h = harness(); h.edit('first\r\n');
    let release!: () => void;
    h.port.afterBodyWrite = vi.fn().mockImplementationOnce(() => new Promise<void>(done => { release = done; }));
    const saving = h.coordinator.flush();
    await vi.waitFor(() => expect(h.port.afterBodyWrite).toHaveBeenCalledOnce());
    h.edit('latest 🧩  \r\n');
    release(); expect(await saving).toBe(true);
    expect(h.save).toHaveBeenCalledTimes(2);
    expect(h.save.mock.calls[0]![1].content).toMatchObject({ source: 'first\r\n' });
    expect(h.save.mock.calls[1]![1].content).toMatchObject({ source: 'latest 🧩  \r\n' });
    expect(h.initial).toMatchObject({ localVersion: 2, committedVersion: 2, baseRevision: 3 });
    expect(h.initial.draft.content).toMatchObject({ source: 'latest 🧩  \r\n' });
  });

  it('leaves an in-flight old session journal intact when ownership changes during acknowledgement', async () => {
    const h = harness(); h.edit('old pending');
    let release!: () => void;
    h.port.afterBodyWrite = () => new Promise<void>(done => { release = done; });
    const saving = h.coordinator.flush();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    const next = h.replace(); h.edit('next session');
    release(); expect(await saving).toBe(false);
    expect(h.committed).not.toHaveBeenCalled();
    expect(next).toMatchObject({ baseRevision: 1, committedVersion: 0, localVersion: 1 });
    expect(h.port.records.get(h.initial.sessionId)!.pending).not.toBeNull();
    expect(await h.recovery.flush()).toBe(true);
    expect(h.port.records.get(next.sessionId)).toMatchObject({ pending: null, draft: { content: { source: 'next session' } } });
  });

  it('checks history raw content before preparing a restore with original version identity', () => {
    const current = note();
    const detail = { id: 'version-1', noteId: current.id, revision: 1, title: '历史', raw: JSON.stringify(current.content), content: current.content, issue: null } as HistoryDetail;
    const snapshot = historyRestoreSnapshot(current, detail);
    expect(snapshot.draft.content).toEqual(current.content);
    expect(snapshot.restore).toMatchObject({ versionId: detail.id, revision: 1, raw: detail.raw, createdAt: current.createdAt });
    expect(() => historyRestoreSnapshot(current, { ...detail, content: markdownContent('mismatched preview') })).toThrow('历史快照');
    expect(() => historyRestoreSnapshot(current, { ...detail, noteId: crypto.randomUUID() })).toThrow('历史快照');
  });
});
