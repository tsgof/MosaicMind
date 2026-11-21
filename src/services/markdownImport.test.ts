import { describe, expect, it, vi } from 'vitest';
import { createMarkdownImport, decodeMarkdownBytes, IMPORT_LIMITS, importTitle, type ImportBackend, type ImportTarget, type MarkdownFilePort } from './markdownImport';
import type { Note } from '../domain/notes';

const samples = ['', '\uFEFF', '\uFEFF\uFEFF正文', '\uFEFF---\r\ntitle: 原块\r\n---\r\n\r\n# 中文 🧩 e\u0301  \r\n\t缩进  \r\n```custom\r\n# literal\r\n```\r\n[引用][id]\r\n[id]: ./其他.md\r\n<script>保留</script>\r\n:::未知语法\r\n', 'LF\n\n尾随  \n', '无末尾换行 🧩', '\n', '只有\uFEFF正文中的标记'];
const target = { projectId: null, folderId: null };
const gate = <T>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { resolve, promise }; };
function setup(count = 2) {
  const files: MarkdownFilePort = { pick: vi.fn(async () => Array.from({ length: count }, (_, i) => ({ token: String(i), name: '同名.md', label: `${i + 1} · 同名.md`, size: 10 }))), read: vi.fn(async token => `正文 ${token}`), release: vi.fn(async () => undefined) };
  const backend: ImportBackend = { create: vi.fn(async (draft, id) => ({ ...draft, id } as Note)), inspectImport: vi.fn(async () => null) };
  const refresh = vi.fn(async () => undefined);
  const store = createMarkdownImport(backend, refresh, files);
  return { store, files, backend, refresh };
}
describe('strict Markdown import content', () => {
  it.each(samples)('reconstructs complete original UTF-8 bytes: %j', text => {
    const bytes = new TextEncoder().encode(text), content = decodeMarkdownBytes(bytes);
    expect(new TextEncoder().encode((content.textFormat.bom ? '\uFEFF' : '') + content.source)).toEqual(bytes);
    expect(content.textFormat.eol).toBe(text.includes('\r\n') ? 'crlf' : 'lf');
  });
  it.each([[0xff], [0xc0, 0xaf], [0xed, 0xa0, 0x80], [0xf0, 0x9f], [0xef, 0xbb]].map(bytes => ({ bytes })))('refuses invalid UTF-8 %j', ({ bytes }) => expect(() => decodeMarkdownBytes(new Uint8Array(bytes))).toThrow('UTF-8'));
  it.each(['a\r\nb\n', 'a\rb', '\r', '\r\n\r'])('explicitly refuses unrepresentable line breaks %j', text => expect(() => decodeMarkdownBytes(new TextEncoder().encode(text))).toThrow('混合换行或单独 CR'));
  it('limits bytes before decoding and derives a bounded filename-only title', () => {
    expect(() => decodeMarkdownBytes(new Uint8Array(IMPORT_LIMITS.fileBytes + 1))).toThrow('1 MiB');
    expect(importTitle(' .md')).toBe('未命名 Markdown'); expect(importTitle('\u0000a\u202E.MD')).toBe('a');
    expect(importTitle('🧩'.repeat(150) + '.md')).toBe('🧩'.repeat(100));
  });
});
describe('batch import state, receipts and cancellation', () => {
  it('cancelled file selection has no document or session side effect', async () => {
    const { store, files, backend, refresh } = setup(); vi.mocked(files.pick).mockResolvedValue([]);
    await store.getState().choose(target); expect(store.getState().phase).toBe('idle'); expect(backend.create).not.toHaveBeenCalled(); expect(refresh).not.toHaveBeenCalled();
  });
  it('deduplicates selection tokens and maintains distinct same-name mappings without reimporting successes', async () => {
    const { store, backend, files, refresh } = setup();
    const selected = await files.pick(); vi.mocked(files.pick).mockResolvedValue([...selected, selected[0]!]);
    await store.getState().choose(target); await store.getState().run(); await store.getState().run();
    expect(backend.create).toHaveBeenCalledTimes(2); expect(new Set(store.getState().items.map(i => i.documentId)).size).toBe(2);
    expect(store.getState().items.every(i => i.status === '成功')).toBe(true); expect(refresh).toHaveBeenCalledOnce();
  });
  it('retains partial success and only rereads failed files on retry', async () => {
    const { store, files, backend } = setup(); vi.mocked(files.read).mockRejectedValueOnce('编码：非法 UTF-8，字节偏移 0').mockResolvedValue('有效');
    await store.getState().choose(target); await store.getState().run();
    expect(store.getState().items.map(i => i.status)).toEqual(['失败', '成功']);
    await store.getState().run(); expect(backend.create).toHaveBeenCalledTimes(2); expect(files.read).toHaveBeenCalledTimes(3);
  });
  it('rejects mixed line breaks before any database submission', async () => {
    const { store, files, backend } = setup(1); vi.mocked(files.read).mockResolvedValue('a\r\nb\n');
    await store.getState().choose(target); await store.getState().run(); expect(backend.create).not.toHaveBeenCalled(); expect(store.getState().items[0]?.error).toContain('策略拒绝');
  });
  it('holds target and retry payload fixed even when the caller changes its target object or source file', async () => {
    const { store, files, backend } = setup(1); const original = { ...target };
    vi.mocked(backend.create).mockRejectedValueOnce(new Error('before commit')).mockImplementation(async (draft, id) => ({ ...draft, id } as Note));
    await store.getState().choose(original); original.folderId = 'changed' as never; await store.getState().run();
    vi.mocked(files.read).mockResolvedValue('新磁盘正文'); await store.getState().run();
    const calls = vi.mocked(backend.create).mock.calls; expect(calls[0]).toEqual(calls[1]); expect(calls[1]?.[2]).toEqual(target); expect(files.read).toHaveBeenCalledOnce();
  });
  it('reconciles response loss as success even when cancellation happens during commit', async () => {
    const { store, backend } = setup(); const commit = gate<Note>(); vi.mocked(backend.create).mockReturnValue(commit.promise);
    vi.mocked(backend.inspectImport).mockImplementation(async (draft, id) => ({ ...draft, id } as Note));
    await store.getState().choose(target); const pending = store.getState().run(); await vi.waitFor(() => expect(backend.create).toHaveBeenCalledOnce());
    store.getState().cancel(); // reject the in-flight IPC after the simulated commit
    // A resolved exact receipt is also sufficient; verify no second commit is started.
    commit.resolve({ id: store.getState().items[0]!.operationId } as Note); await pending;
    expect(store.getState().items.map(i => i.status)).toEqual(['成功', '已取消']); expect(backend.create).toHaveBeenCalledOnce();
  });
  it('lost write response reads the exact receipt and never repeats a successful create', async () => {
    const { store, backend } = setup(1); vi.mocked(backend.create).mockRejectedValue(new Error('response lost'));
    vi.mocked(backend.inspectImport).mockImplementation(async (draft, id) => ({ ...draft, id } as Note));
    await store.getState().choose(target); await store.getState().run(); await store.getState().run(); expect(backend.create).toHaveBeenCalledOnce(); expect(store.getState().items[0]?.status).toBe('成功');
  });
  it('unknown results cannot be dismissed or closed; retry first reconciles without another write', async () => {
    const { store, backend } = setup(1); vi.mocked(backend.create).mockRejectedValue(new Error('lost')); vi.mocked(backend.inspectImport).mockRejectedValue(new Error('db unavailable'));
    await store.getState().choose(target); await store.getState().run(); await store.getState().dismiss();
    expect(store.getState().items[0]?.status).toBe('未确认'); expect(await store.getState().flush()).toBe(false);
    vi.mocked(backend.inspectImport).mockImplementation(async (draft, id) => ({ ...draft, id } as Note));
    await store.getState().run(); expect(backend.create).toHaveBeenCalledOnce(); expect(await store.getState().flush()).toBe(true);
  });
  it('close cancellation waits for a read and prevents that read from starting a commit', async () => {
    const { store, files, backend } = setup(); const reading = gate<string>(); vi.mocked(files.read).mockReturnValue(reading.promise);
    await store.getState().choose(target); const running = store.getState().run(); const closing = store.getState().flush();
    reading.resolve('正文'); await running; expect(await closing).toBe(true); expect(backend.create).not.toHaveBeenCalled(); expect(store.getState().items.every(i => i.status === '已取消')).toBe(true);
  });
  it('close reconciliation refreshes once when an unknown write becomes confirmed, so a body failure can keep a current list open', async () => {
    const { store, backend, refresh } = setup(1); vi.mocked(backend.create).mockRejectedValue(new Error('lost')); vi.mocked(backend.inspectImport).mockRejectedValue(new Error('offline'));
    await store.getState().choose(target); await store.getState().run(); expect(refresh).not.toHaveBeenCalled();
    vi.mocked(backend.inspectImport).mockImplementation(async (draft, id) => ({ ...draft, id } as Note));
    expect(await store.getState().flush()).toBe(true); expect(refresh).toHaveBeenCalledOnce(); expect(backend.create).toHaveBeenCalledOnce();
  });
});

it('preflights a single OS offer without writing; confirmation uses the frozen bytes and target once', async () => {
  const { store, files, backend } = setup(1);
  files.acceptOffer = async () => files.pick();
  vi.mocked(files.read).mockResolvedValueOnce('\uFEFF# 原始预检\r\n尾空格  \r\n');
  const location: ImportTarget = { ...target };
  await store.getState().preflightOffer('1', location, '原固定目标');
  const { operationId, draft, size } = store.getState().items[0]!;
  expect(size).toBe(new TextEncoder().encode('\uFEFF# 原始预检\r\n尾空格  \r\n').byteLength);
  expect(draft?.content).toMatchObject({ source: '# 原始预检\r\n尾空格  \r\n', textFormat: { eol: 'crlf', bom: true } });
  expect(backend.create).not.toHaveBeenCalled(); expect(files.release).toHaveBeenCalledOnce();
  location.projectId = crypto.randomUUID();
  vi.mocked(files.read).mockResolvedValue('文件后来变化');
  await Promise.all([store.getState().run(), store.getState().run()]);
  expect(backend.create).toHaveBeenCalledExactlyOnceWith(draft, operationId, { ...target, source: 'windows_open' });
  expect(files.read).toHaveBeenCalledOnce();
});
it.each(['invalid', 'cancel'] as const)('does not allow import after a rejected OS preflight (%s)', async cause => {
  const { store, files, backend } = setup(1);
  files.acceptOffer = async () => files.pick();
  const read = gate<string>(); vi.mocked(files.read).mockReturnValue(read.promise);
  const preflighting = store.getState().preflightOffer('2', target, '固定目标');
  await vi.waitFor(() => expect(files.read).toHaveBeenCalled());
  if (cause === 'cancel') store.getState().cancel();
  read.resolve(cause === 'invalid' ? '混合\r\n和\n' : '已取消');
  await preflighting;
  expect(store.getState().phase).toBe('results');
  await store.getState().run();
  expect(backend.create).not.toHaveBeenCalled(); expect(files.read).toHaveBeenCalledOnce();
  expect(files.release).toHaveBeenCalledOnce();
});

it('does not let confirmation overtake cancellation of an OS preflight', async () => {
  const { store, files, backend } = setup(1);
  files.acceptOffer = async () => files.pick();
  await store.getState().preflightOffer('3', target, '固定目标');
  const release = gate<void>(); vi.mocked(files.release).mockReturnValueOnce(release.promise);
  const dismiss = store.getState().dismiss(); await store.getState().run();
  expect(backend.create).not.toHaveBeenCalled();
  release.resolve(undefined); await dismiss;
  expect(store.getState().phase).toBe('idle');
});
