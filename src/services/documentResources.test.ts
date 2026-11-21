import { describe, expect, it, vi } from 'vitest';
import { createResourceTasks, type ResourceFiles, type ResourceTarget, type SelectedResource } from './documentResources';
import type { PreparedResource, ResourceBackend, ResourceReceipt } from '../domain/documentResources';
import { resourceId, resourceReference } from '../domain/resourceReferences';
import { analyzeMarkdown } from './markdownPipeline';

const target: ResourceTarget = { noteId: crypto.randomUUID(), projectId: null, title: '目标', sessionId: crypto.randomUUID() };
const selected = (name = '中文 🧩 [a] &<>.png'): SelectedResource => ({ token: name, name, size: 12 });
const prepared = (id: string, name = '中文 🧩 [a] &<>.png'): PreparedResource => ({ storageId: id, source: `mosaicmind-asset://${id}`, name, mime: 'image/png', kind: 'image', sha256: 'a'.repeat(64), size: 12, dimensions: { width: 1, height: 1 } });
function harness() {
  let active: ResourceTarget | null = target, blocked = false;
  const receipts = new Map<string, ResourceReceipt>();
  const backend: ResourceBackend = {
    commitResource: vi.fn(async request => { const receipt = { id: request.id, noteId: request.noteId, assetId: crypto.randomUUID(), name: request.file.name, image: request.file.kind === 'image' }; receipts.set(request.id, receipt); return receipt; }),
    inspectResource: vi.fn(async request => receipts.get(request.id) ?? null),
  };
  const files: ResourceFiles = {
    select: vi.fn(async () => [selected()]), prepare: vi.fn(async (item, id) => prepared(id, item.name)),
    inspect: vi.fn(async () => null), verify: vi.fn(async () => undefined), discard: vi.fn(async () => undefined),
  };
  const tasks = createResourceTasks(backend, () => active, () => blocked, files);
  const insert = vi.fn(() => true); tasks.getState().setEditor({ noteId: target.noteId, sessionId: target.sessionId, insert });
  return { tasks, backend, files, insert, receipts, switch: (next: ResourceTarget | null) => { active = next; }, block: () => { blocked = true; } };
}
describe('managed resource operations', () => {
  it('rejects a stale editor port after reopening the same document and permits explicit insertion through the current session', async () => {
    const h = harness(); h.tasks.getState().receive([selected()]); await h.tasks.getState().run();
    const next = { ...target, sessionId: crypto.randomUUID() }; h.switch(next);
    h.tasks.getState().insert(); expect(h.insert).not.toHaveBeenCalled();
    expect(h.tasks.getState().items[0]!.status).toBe('就绪');
    h.tasks.getState().setEditor({ noteId: next.noteId, sessionId: next.sessionId, insert: h.insert });
    h.tasks.getState().insert(); expect(h.insert).toHaveBeenCalledOnce();
  });
  it.each(['noteId', 'id', 'name', 'image'] as const)('retains an unknown resource task when the %s receipt field mismatches its original request', async field => {
    const h = harness(), original = h.backend.commitResource;
    h.backend.commitResource = vi.fn(async request => {
      const receipt = await original(request);
      if (field === 'image') return { ...receipt, image: !receipt.image };
      return { ...receipt, [field]: crypto.randomUUID() };
    });
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run();
    expect(h.tasks.getState().items[0]!.status).toBe('未确认');
    expect(h.files.verify).not.toHaveBeenCalled(); h.tasks.getState().insert(); expect(h.insert).not.toHaveBeenCalled();
    const request = h.tasks.getState().items[0]!.request;
    await h.tasks.getState().run();
    expect(h.tasks.getState().items[0]!.status).toBe('就绪');
    expect(h.tasks.getState().items[0]!.request).toBe(request); expect(h.backend.commitResource).toHaveBeenCalledOnce();
    h.tasks.getState().insert(); expect(h.insert).toHaveBeenCalledOnce();
  });
  it('deduplicates selections and requires separate preparation and current-cursor insertion', async () => {
    const h = harness(); h.tasks.getState().receive([selected(), selected(), selected('same name.png')]);
    expect(h.backend.commitResource).not.toHaveBeenCalled(); expect(h.tasks.getState().items).toHaveLength(2);
    await h.tasks.getState().run(); expect(h.insert).not.toHaveBeenCalled(); expect(h.tasks.getState().items.every(i => i.status === '就绪')).toBe(true);
    h.tasks.getState().insert(); h.tasks.getState().insert(); await h.tasks.getState().run();
    expect(h.insert).toHaveBeenCalledTimes(1); expect(h.backend.commitResource).toHaveBeenCalledTimes(2); expect(h.tasks.getState().items.every(i => i.status === '已插入草稿')).toBe(true);
  });
  it('uses a fixed request after a known DB failure even if the source changes', async () => {
    const h = harness(); vi.mocked(h.backend.commitResource).mockRejectedValueOnce(new Error('database failure'));
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); const request = h.tasks.getState().items[0]!.request!;
    expect(h.tasks.getState().items[0]!.status).toBe('失败'); await h.tasks.getState().run();
    expect(vi.mocked(h.backend.commitResource).mock.calls[1]![0]).toBe(request); expect(Object.isFrozen(request)).toBe(true); expect(Object.isFrozen(request.file.dimensions)).toBe(true); expect(h.files.prepare).toHaveBeenCalledTimes(1);
  });
  it('reconciles a lost DB response without creating a new operation or reference', async () => {
    const h = harness(); const original = h.backend.commitResource;
    h.backend.commitResource = vi.fn(async request => { await original(request); throw new Error('response lost'); });
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); await h.tasks.getState().run();
    expect(h.tasks.getState().items[0]!.status).toBe('就绪'); expect(h.backend.commitResource).toHaveBeenCalledTimes(1); expect(h.backend.inspectResource).toHaveBeenCalledTimes(1);
  });
  it('blocks cleanup and close for unknown DB results, then checks the original receipt', async () => {
    const h = harness(); vi.mocked(h.backend.commitResource).mockRejectedValue(new Error('lost')); vi.mocked(h.backend.inspectResource).mockRejectedValue(new Error('offline'));
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); expect(await h.tasks.getState().flush()).toBe(false);
    await h.tasks.getState().dismiss(); expect(h.files.discard).not.toHaveBeenCalled(); expect(h.tasks.getState().phase).toBe('results');
    vi.mocked(h.backend.inspectResource).mockResolvedValue(null); expect(await h.tasks.getState().flush()).toBe(true); expect(h.tasks.getState().items[0]!.status).toBe('失败');
  });
  it('reconciles a lost native completion and reuses its immutable managed copy on retry', async () => {
    const h = harness(); vi.mocked(h.files.prepare).mockRejectedValueOnce(new Error('native response lost'));
    vi.mocked(h.files.inspect).mockImplementation(async (id, name) => prepared(id, name));
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); expect(h.tasks.getState().items[0]!.request).toBeDefined();
    await h.tasks.getState().run(); expect(h.files.prepare).toHaveBeenCalledTimes(1); expect(h.tasks.getState().items[0]!.status).toBe('就绪');
  });
  it('holds close for unknown native results until the write can be checked', async () => {
    const h = harness(); vi.mocked(h.files.prepare).mockRejectedValue(new Error('lost')); vi.mocked(h.files.inspect).mockRejectedValue(new Error('offline'));
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); expect(h.tasks.getState().items[0]).toMatchObject({ status: '未确认', stage: '存储' }); expect(await h.tasks.getState().flush()).toBe(false);
    vi.mocked(h.files.inspect).mockResolvedValue(null); expect(await h.tasks.getState().flush()).toBe(true); expect(h.backend.commitResource).not.toHaveBeenCalled();
  });
  it('keeps partial success and retries only failed items', async () => {
    const h = harness(); vi.mocked(h.files.prepare).mockImplementationOnce(async () => { throw new Error('storage'); });
    h.tasks.getState().receive([selected('one.png'), selected('two.png')]); await h.tasks.getState().run(); const success = h.tasks.getState().items[1]!.receipt;
    expect(h.tasks.getState().items.map(i => i.status)).toEqual(['失败', '就绪']); await h.tasks.getState().run(); expect(h.tasks.getState().items[1]!.receipt).toBe(success); expect(h.backend.commitResource).toHaveBeenCalledTimes(2);
  });
  it('waits for in-flight preparation on cancel, cleans unpublished files and never associates later items', async () => {
    const h = harness(); let resolve!: (file: PreparedResource) => void;
    vi.mocked(h.files.prepare).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    h.tasks.getState().receive([selected('one.png'), selected('two.png')]); const running = h.tasks.getState().run(); h.tasks.getState().cancel();
    const id = h.tasks.getState().items[0]!.id; resolve(prepared(id)); await running;
    expect(h.backend.commitResource).not.toHaveBeenCalled(); expect(h.files.discard).toHaveBeenCalledWith(id); expect(h.tasks.getState().items.map(i => i.status)).toEqual(['已取消', '已取消']); expect(h.tasks.getState().items[0]!.request).toBeUndefined();
  });
  it('keeps an in-flight DB success on cancel and skips remaining items', async () => {
    const h = harness(); let resolve!: (receipt: ResourceReceipt) => void;
    vi.mocked(h.backend.commitResource).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    h.tasks.getState().receive([selected('one.png'), selected('two.png')]); const running = h.tasks.getState().run();
    await vi.waitFor(() => expect(h.backend.commitResource).toHaveBeenCalled()); h.tasks.getState().cancel(); const item = h.tasks.getState().items[0]!;
    resolve({ id: item.id, noteId: target.noteId, assetId: crypto.randomUUID(), name: item.name, image: true }); await running;
    expect(h.tasks.getState().items.map(i => i.status)).toEqual(['就绪', '已取消']); expect(h.files.discard).not.toHaveBeenCalled();
  });
  it('pins target during selection and never inserts into a switched document', async () => {
    const h = harness(); let pick!: (items: SelectedResource[]) => void; vi.mocked(h.files.select).mockImplementationOnce(() => new Promise(resolve => { pick = resolve; }));
    const choosing = h.tasks.getState().choose(); h.switch({ ...target, noteId: crypto.randomUUID(), projectId: crypto.randomUUID() }); pick([selected()]); await choosing; await h.tasks.getState().run(); h.tasks.getState().insert();
    expect(h.tasks.getState().target).toEqual(target); expect(vi.mocked(h.backend.commitResource).mock.calls[0]![0]).toMatchObject({ noteId: target.noteId, projectId: null }); expect(h.insert).not.toHaveBeenCalled(); expect(h.tasks.getState().error).toContain('已切换');
    h.switch(target); h.tasks.getState().insert(); expect(h.insert).toHaveBeenCalledOnce();
  });
  it('does not report a missing managed copy as ready or insert it', async () => {
    const h = harness(); vi.mocked(h.files.verify).mockRejectedValueOnce(new Error('missing file'));
    h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); h.tasks.getState().insert(); expect(h.insert).not.toHaveBeenCalled(); expect(h.tasks.getState().items[0]).toMatchObject({ status: '失败', stage: '资源核实' });
    await h.tasks.getState().run(); expect(h.backend.commitResource).toHaveBeenCalledTimes(1); expect(h.tasks.getState().items[0]!.status).toBe('就绪');
  });
  it('rejects batch, size and empty files before reading and keeps confirmed successes on dismiss', async () => {
    const h = harness(); h.tasks.getState().receive(Array.from({ length: 17 }, (_, n) => selected(`${n}.png`))); expect(h.tasks.getState().error).toContain('16');
    await h.tasks.getState().dismiss(); h.tasks.getState().receive([{ ...selected(), size: 0 }]); await h.tasks.getState().run(); expect(h.files.prepare).not.toHaveBeenCalled();
    await h.tasks.getState().dismiss(); h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); await h.tasks.getState().dismiss(); expect(h.tasks.getState().phase).toBe('idle'); expect(h.receipts.size).toBe(1);
  });
  it('freezes new work during close and keeps a failed composition/read-only insertion retryable', async () => {
    const h = harness(); h.tasks.getState().receive([selected()]); await h.tasks.getState().run(); h.insert.mockReturnValueOnce(false); h.tasks.getState().insert(); expect(h.tasks.getState().items[0]!.status).toBe('就绪');
    h.block(); h.tasks.getState().insert(); expect(h.insert).toHaveBeenCalledTimes(1); expect(await h.tasks.getState().flush()).toBe(true);
  });
});

describe('logical resource grammar and AST boundaries', () => {
  it('escapes display names without leaking paths or confusing logical, material and storage IDs', () => {
    const id = crypto.randomUUID(), receipt = { id, noteId: target.noteId, assetId: crypto.randomUUID(), name: '中文 🧩 [x] \\ &<>!*_`\n.png', image: true };
    const source = resourceReference(receipt); const ast = analyzeMarkdown(source).ast;
    expect(ast.children[0]).toMatchObject({ type: 'paragraph', children: [{ type: 'image', url: `mosaicmind-resource:${id}`, alt: receipt.name.replace('\n', ' ') }] });
    expect(source).not.toContain(receipt.assetId); expect(resourceId(`mosaicmind-resource:${id}`)).toBe(id);
  });
  it.each(['../x.png', 'https://remote/x.png', 'file:///C:/x', 'mosaicmind-asset://00000000-0000-0000-0000-000000000000', 'mosaicmind-resource:../secret', 'mosaicmind-resource:00000000-0000-0000-0000-000000000000?x'])('never resolves unauthorized reference %s', value => { expect(resourceId(value)).toBeNull(); });
  it('uses inline and reference AST images while leaving code, HTML and relative paths inert', () => {
    const uri = `mosaicmind-resource:${crypto.randomUUID()}`;
    const analysis = analyzeMarkdown(`![a](${uri})\n![b][ref]\n\n[ref]: ${uri}\n\n\`![code](${uri})\`\n\n<img src="${uri}">\n\n![relative](./photo.png)`);
    expect(JSON.stringify(analysis.tree).match(/dataResource"/g)).toHaveLength(2);
    expect(JSON.stringify(analysis.tree)).not.toContain('"tagName":"img"');
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

it('rejects a replacement whose project changes while the native picker is pending', async () => {
  const h = harness();
  const picker = deferred<SelectedResource[]>();
  vi.mocked(h.files.select).mockReturnValueOnce(picker.promise);
  const choosing = h.tasks.getState().choose({ snapshot: { source: '', localVersion: 0, imageFrom: 0, ...target }, isActive: () => true, onApplied: () => {} });
  h.switch({ ...target, projectId: crypto.randomUUID() });
  picker.resolve([selected()]); await choosing;
  expect(h.tasks.getState()).toMatchObject({ items: [], error: expect.stringContaining('所选引用已过期') });
  await h.tasks.getState().run(); h.tasks.getState().insert();
  expect(h.backend.commitResource).not.toHaveBeenCalled(); expect(h.insert).not.toHaveBeenCalled();
});
it('closing a prepared replacement prevents confirmation even before async cleanup finishes', async () => {
  const h = harness();
  const close = deferred<void>(); h.files.release = () => close.promise;
  const replaceImage = vi.fn(() => true);
  h.tasks.getState().setEditor({ noteId: target.noteId, sessionId: target.sessionId, insert: h.insert, replaceImage });
  await h.tasks.getState().choose({ snapshot: { source: '', localVersion: 0, imageFrom: 0, ...target }, isActive: () => true, onApplied: () => {} });
  await h.tasks.getState().run();
  const dismissal = h.tasks.getState().dismiss(); h.tasks.getState().insert();
  close.resolve(); await dismissal;
  expect(replaceImage).not.toHaveBeenCalled(); expect(h.insert).not.toHaveBeenCalled(); expect(h.files.discard).not.toHaveBeenCalled();
  expect(h.tasks.getState().phase).toBe('idle');
});

it('does not commit a prepared resource when the document snapshot expires during import', async () => {
  const h = harness();
  const preparing = deferred<PreparedResource>();
  let active = true;
  vi.mocked(h.files.prepare).mockReturnValueOnce(preparing.promise);
  await h.tasks.getState().choose({ snapshot: { source: '', localVersion: 0, imageFrom: 0, ...target }, isActive: () => active, onApplied: () => {} });
  const task = h.tasks.getState().run();
  const id = h.tasks.getState().items[0]!.id;
  active = false; preparing.resolve(prepared(id)); await task;
  expect(h.backend.commitResource).not.toHaveBeenCalled(); expect(h.files.discard).toHaveBeenCalledWith(id);
  expect(h.tasks.getState().items[0]).toMatchObject({ status: '已取消', problem: expect.stringContaining('已过期') });
});

it('reports a crop encoding failure without preparing or associating any file', async () => {
  const h = harness();
  await h.tasks.getState().prepareCrop({ snapshot: { source: '', localVersion: 0, imageFrom: 0, ...target }, isActive: () => true, onApplied: () => {} }, async () => { throw Error('PNG encoding failure'); });
  expect(h.tasks.getState()).toMatchObject({ phase: 'results', error: expect.stringContaining('PNG encoding failure') });
  expect(h.files.prepare).not.toHaveBeenCalled(); expect(h.backend.commitResource).not.toHaveBeenCalled();
});
it.each(['expired', 'cancelled'] as const)('does not write or retarget an unfinished crop (%s)', async failure => {
  const h = harness();
  const encoding = deferred<File>();
  let active = true;
  const task = h.tasks.getState().prepareCrop({ snapshot: { source: '', localVersion: 0, imageFrom: 0, ...target }, isActive: () => active, onApplied: () => {} }, () => encoding.promise);
  expect(h.tasks.getState().phase).toBe('selecting');
  if (failure === 'expired') active = false;
  else h.tasks.getState().cancel();
  encoding.resolve(new File(['synthetic'], 'crop.png')); await task;
  h.tasks.getState().insert();
  expect(h.files.prepare).not.toHaveBeenCalled(); expect(h.backend.commitResource).not.toHaveBeenCalled(); expect(h.insert).not.toHaveBeenCalled();
});
