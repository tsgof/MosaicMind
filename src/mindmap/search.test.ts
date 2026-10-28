import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCommand, newDocument, type MindmapDocument } from './domain';
import { MindmapWorkspace } from './workspace';
import type { MindmapRepository } from './repository';
import { findTopics } from './search';
import { createMindmapSearchTools } from './searchTools';
const live: MindmapWorkspace[] = [];
afterEach(() => live.splice(0).forEach((w) => w.dispose()));
async function setup() {
  let d = newDocument(null);
  d = applyCommand(d, { type: 'add', parentId: d.rootId });
  const branch = d.topics.at(-1)!;
  branch.collapsed = true;
  d = applyCommand(d, { type: 'add', parentId: branch.id });
  const child = d.topics.at(-1)!;
  child.text = '长中文搜索'.repeat(500);
  child.note = 'Note-ONLY 备注';
  d = applyCommand(d, { type: 'add', parentId: null });
  d.topics.at(-1)!.text = 'Free TOPIC';
  d.topics.find((t) => t.id === branch.id)!.collapsed = true;
  const repository = {
    load: async (id: string) => ({ document: { ...d, id }, revision: 1, deletedAt: null }),
    view: vi.fn(async () => {}),
    checkpoint: vi.fn(async () => {}),
  } as unknown as MindmapRepository;
  const w = new MindmapWorkspace(repository);
  live.push(w);
  await w.open(d.id);
  return { w, d, child, branch };
}
async function ready(w: MindmapWorkspace) {
  await vi.waitFor(() => expect(w.search.store.getState().phase).toBe('ready'));
}
describe('map-bound cancellable search', () => {
  it('finds collapsed descendants and free topics, literal/case/notes rules, no undo/fold/selection writes', async () => {
    const { w, d, child, branch } = await setup();
    w.select([d.rootId, branch.id]);
    const before = w.get()!;
    w.search.open();
    w.search.query('中文搜索');
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([child.id]);
    expect(w.search.next(1)).toBe(true);
    expect(w.search.store.getState().folds[branch.id]).toBe(false);
    expect(w.get()!.document).toBe(before.document);
    expect(w.get()!.view.selection).toEqual(before.view.selection);
    expect(w.get()!.history).toEqual(before.history);
    expect(w.get()!.navigationCollapsed).toEqual({});
    w.search.query('note-only');
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([]);
    w.search.query('note-only', { notes: true });
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([child.id]);
    w.search.query('note-only', { caseSensitive: true });
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([]);
    w.search.query('free', { caseSensitive: false });
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([d.topics.at(-1)!.id]);
    w.search.query('.*');
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([]);
    w.search.close();
    expect(w.search.store.getState().folds).toEqual({});
    expect(w.get()!.document.topics[1]!.collapsed).toBe(true);
  });
  it('rejects old results on edits, fast queries, IME, switch and close; keeps draft', async () => {
    const { w, d, child } = await setup();
    w.search.open();
    w.search.query('中文');
    await ready(w);
    const request = w.search.store.getState().requestId;
    w.search.query('不存在');
    expect(w.search.activate(0, request)).toBe(false);
    await ready(w);
    w.beginEdit(child.id);
    w.input('尚未提交的草稿');
    w.search.query('草稿');
    await ready(w);
    expect(w.search.store.getState().ids).toEqual([child.id]);
    expect(w.search.activate(0)).toBe(false);
    w.composition(true);
    expect(w.search.store.getState().ids).toEqual([]);
    expect(w.search.open()).toBe(false);
    w.input('正在组合');
    w.composition(false);
    w.search.query('组合');
    await ready(w);
    expect(w.get()!.edit?.text).toBe('正在组合');
    expect(w.get()!.document.topics.find((t) => t.id === child.id)?.text).toBe(child.text);
    await w.open('another-map');
    expect(w.search.store.getState().open).toBe(false);
    expect(w.get(d.id)!.edit?.text).toBe('正在组合');
    w.search.open();
    w.search.query('中文');
    w.store.setState({ closing: true });
    await Promise.resolve();
    expect(w.search.store.getState().open).toBe(false);
  });
  it('yields real progress and cancels/retries original query without stale publication', async () => {
    const { w, d } = await setup();
    const large: MindmapDocument = {
      ...d,
      topics: Array.from({ length: 5000 }, (_, i) => ({ ...d.topics[0]!, id: `topic-${i}`, text: '合成中文' })),
    };
    const abort = new AbortController(),
      progress = vi.fn((processed: number) => {
        if (processed > 0) abort.abort();
      });
    expect(await findTopics(large, '中文', { notes: false, caseSensitive: false }, abort.signal, progress)).toBeNull();
    expect(progress).toHaveBeenCalled();
    expect(progress.mock.calls[0]![0]).toBeGreaterThan(0);
    expect(progress.mock.calls[0]![0]).toBeLessThan(large.topics.length);
    w.search.open();
    w.search.query('中文');
    w.search.cancel();
    await Promise.resolve();
    expect(w.search.store.getState().phase).toBe('cancelled');
    w.search.query(w.search.store.getState().query);
    await ready(w);
    expect(w.search.store.getState().ids.length).toBe(1);
  });
  it('MCP shares UI state, validates schema/authorization, request identity and pagination', async () => {
    const { w, d } = await setup(),
      tools = createMindmapSearchTools(w, () => [d.id]),
      denied = createMindmapSearchTools(w, () => []);
    expect(await tools.handle('tools/list')).toHaveProperty('tools');
    expect(denied.run({ action: 'open', mapId: d.id }).error?.code).toBe('permission_denied');
    const opened = tools.run({ action: 'open', mapId: d.id });
    expect(opened.mapId).toBe(d.id);
    expect(
      tools.run({
        action: 'query',
        requestId: opened.requestId,
        query: '中文',
        notes: false,
        caseSensitive: false,
        extra: 1,
      }).error?.code,
    ).toBe('invalid_arguments');
    tools.run({ action: 'query', requestId: opened.requestId, query: '中文', notes: false, caseSensitive: false });
    await ready(w);
    expect(tools.run({ action: 'activate', requestId: opened.requestId, index: 0 }).error?.code).toBe('stale_request');
    const status = tools.run({ action: 'status' });
    expect(status.results[0]?.topicId).toBe(d.topics[2]!.id);
    expect(tools.run({ action: 'activate', requestId: status.requestId, index: 0 }).active).toBe(0);
    expect(denied.run({ action: 'status' }).results).toEqual([]);
    tools.run({ action: 'cancel', requestId: status.requestId });
    expect(w.search.store.getState().phase).toBe('cancelled');
  });
});

it('restarts for same-text draft identities instead of leaving an invalidated request running', async () => {
  const d = newDocument(null);
  const w = new MindmapWorkspace({
    load: async () => ({ document: d, revision: 1, deletedAt: null }),
    view: async () => {},
    checkpoint: async () => {},
  } as unknown as MindmapRepository);
  live.push(w);
  await w.open(d.id);
  w.beginEdit(d.rootId);
  w.search.open();
  w.search.query('中心');
  w.input(w.get()!.edit!.text);
  await ready(w);
  expect(w.search.store.getState().ids).toEqual([d.rootId]);
});
