import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { framedHash, historyHashes } from './historyHash';
import { createHistoryBrowser, sourceDifference, sourceNotation } from './noteHistory';
import { markdownContent } from '../domain/noteContent';
import type { HistoryBackend, HistoryDetail, HistoryPage } from '../domain/noteHistory';

const deferred = <T>() => {
  let resolve!: (value: T) => void, reject!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const page = (revision = 1, noteId = 'one'): HistoryPage => ({
  items: [
    {
      id: String(revision),
      noteId,
      revision,
      title: '标题',
      createdAt: '2026-01-01T00:00:00Z',
      reason: 'save',
      format: 'markdown',
      bytes: 10,
      contentHash: null,
      snapshotHash: null,
      hashState: 'pending-v1',
      protectedUntil: null,
      restoredFrom: null,
      group: '2026-01-01T00',
    },
  ],
  next: { noteId, epoch: 1, before: revision },
  range: { epoch: 1, count: 1, bytes: 10, oldest: 1, newest: revision, removed: 0 },
});
describe('T11 history query isolation and exact representations', () => {
  it('frames UTF-8 fields unambiguously and matches an independent SHA-256 implementation', () => {
    const fields = ['mosaicmind.content-json.v1', '\ufeff中文 e\u0301 🧩  \r\n'];
    const h = createHash('sha256');
    for (const f of fields) {
      const b = Buffer.from(f);
      const n = Buffer.alloc(4);
      n.writeUInt32BE(b.length);
      h.update(n);
      h.update(b);
    }
    expect(framedHash(fields[0]!, fields[1]!)).toBe(h.digest('hex'));
    expect(framedHash('x', 'ab', 'c')).not.toBe(framedHash('x', 'a', 'bc'));
  });
  it('excludes title from content hash while including it in the snapshot hash', () => {
    const raw = JSON.stringify(markdownContent('same'));
    const a = historyHashes('A', raw),
      b = historyHashes('B', raw);
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.snapshotHash).not.toBe(b.snapshotHash);
  });
  it.each(['\n', '\r\n', '\ufeffx', 'x  ', 'x\n', 'é', 'e\u0301'])(
    'hashes exact source %j without normalization',
    (source) => {
      expect(historyHashes('t', JSON.stringify(markdownContent(source))).contentHash).not.toBe(
        historyHashes('t', JSON.stringify(markdownContent('x'))).contentHash,
      );
    },
  );
  it('hashes format separately even with equal source, and refuses unknown/corrupt records', () => {
    const a = markdownContent('A'),
      b = { ...a, textFormat: { ...a.textFormat, bom: true } };
    expect(historyHashes('', JSON.stringify(a))).not.toEqual(historyHashes('', JSON.stringify(b)));
    expect(() => historyHashes('', '{"format":"markdown","schemaVersion":9}')).toThrow();
    expect(() => historyHashes('', '{')).toThrow();
  });
  it.each([
    ['A\r\n', 'A\n'],
    ['\ufeffA', 'A'],
    ['é', 'e\u0301'],
    ['x  \n', 'x\n'],
    ['🧩a', '🧩b'],
    ['', ''],
    ['abc', 'abc'],
  ])('preserves exact diff slices %j → %j', (a, b) => {
    const d = sourceDifference(a, b);
    expect(a.slice(0, d.start) + d.added + a.slice(d.endA)).toBe(b);
    expect(d.removed).toBe(a.slice(d.start, d.endA));
    expect(d.equal).toBe(a === b);
    expect(JSON.parse(sourceNotation(a).replaceAll('\\uFEFF', '\\ufeff'))).toBe(a);
  });
  it('shows a real empty list and allows a failed first-page retry', async () => {
    const backend = {
      historyPage: vi
        .fn()
        .mockRejectedValueOnce(new Error('read failed'))
        .mockResolvedValue({ ...page(), items: [], next: null }),
      historyDetail: vi.fn(),
    } as HistoryBackend;
    const s = createHistoryBrowser(backend);
    await s.getState().reset('one');
    expect(s.getState().error).toBe('read failed');
    await s.getState().reset('one');
    expect(s.getState()).toMatchObject({ items: [], loading: false, error: null });
  });
  it.each([false, true])('ignores a late old document success/error (error=%s)', async (error) => {
    const first = deferred<HistoryPage>();
    const backend = {
      historyPage: vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(page(9, 'two')),
      historyDetail: vi.fn(),
    } as HistoryBackend;
    const s = createHistoryBrowser(backend),
      p = s.getState().reset('one');
    await s.getState().reset('two');
    if (error) first.reject(new Error('old error'));
    else first.resolve(page());
    await p;
    expect(s.getState().noteId).toBe('two');
    expect(s.getState().items[0]?.revision).toBe(9);
    expect(s.getState().error).toBeNull();
  });
  it('suppresses duplicate load-more and retains a failed cursor for retry', async () => {
    const more = deferred<HistoryPage>();
    const backend = {
      historyPage: vi
        .fn()
        .mockResolvedValueOnce(page(3))
        .mockReturnValueOnce(more.promise)
        .mockRejectedValueOnce(new Error('集合已失效')),
      historyDetail: vi.fn(),
    } as HistoryBackend;
    const s = createHistoryBrowser(backend);
    await s.getState().reset('one');
    const loading = s.getState().more();
    await s.getState().more();
    expect(backend.historyPage).toHaveBeenCalledTimes(2);
    more.resolve(page(2));
    await loading;
    await s.getState().more();
    expect(s.getState().items.map((i) => i.revision)).toEqual([3, 2]);
    expect(s.getState().error).toBe('集合已失效');
  });
  it('discards late detail when selection changes or maintenance resets the query', async () => {
    const detail = deferred<HistoryDetail>();
    const backend = {
      historyPage: vi.fn().mockResolvedValue(page()),
      historyDetail: vi.fn().mockReturnValue(detail.promise),
    } as HistoryBackend;
    const s = createHistoryBrowser(backend);
    await s.getState().reset('one');
    const p = s.getState().select('one');
    await s.getState().reset('one');
    detail.resolve({ ...page().items[0]!, raw: '{}', content: null, issue: 'unknown' });
    await p;
    expect(s.getState().detail).toBeNull();
    expect(s.getState().detailLoading).toBe(false);
  });
});
