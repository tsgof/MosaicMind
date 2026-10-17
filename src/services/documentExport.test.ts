import { describe, expect, it, vi } from 'vitest';
import { createDocumentExport, type ExportFiles, type ExportResult } from './documentExport';
import { analyzeMarkdown } from './markdownPipeline';
import { encodeMarkdown, patchExportSource } from './markdownExportSource';
import { decodeMarkdownBytes } from './markdownImport';
import { markdownContent } from '../domain/noteContent';
const id = '11111111-2222-3333-4444-555555555555';
const url = `mosaicmind-resource:${id}`;
describe('T9 source and byte fidelity', () => {
  it.each(['', '\ufeff', '\ufeff\ufeff', '中文 🧩 e\u0301  \n\n', '\ufeff# H1独立\r\n尾空格  \r\n', '# no ending', '\ufeff\ufeff尾空格  \r\n'])('recovers complete unchanged T7 bytes %j', text => {
    const original = new TextEncoder().encode(text);
    expect(encodeMarkdown(decodeMarkdownBytes(original))).toEqual(original);
  });
  it.each([false, true])('separates encoding BOM from source FEFF: %j', bom => {
    const content = markdownContent('\ufeffunknown  \r\n'); content.textFormat.bom = bom;
    expect(encodeMarkdown(content)).toEqual(new TextEncoder().encode((bom ? '\ufeff' : '') + content.source));
  });
  it('uses AST UTF-16/CRLF positions, shared definitions and only destination patches', () => {
    const source = `🧩 中文\r\n![转义\\[x\\]](<${url}> "标题")\r\n[a](${url})\r\n![x][shared] [y][shared]\r\n\r\n[shared]: ${url} "标 题"\r\n\r\n\`${url}\`\r\n\r\n\`\`\`md\r\n![x](${url})\r\n\`\`\`\r\n<div data-src="${url}">raw</div>\r\n`;
    const parsed = analyzeMarkdown(source).exportTargets!;
    expect(parsed.rejected).toBe(0); expect(parsed.targets).toHaveLength(3);
    expect(parsed.targets.map(t => t.kind)).toEqual(['image', 'link', 'definition']);
    parsed.targets.forEach(t => expect(source.slice(t.start, t.end)).toBe(url));
    const patches = parsed.targets.map(t => ({ ...t, value: '%E4%B8%AD%20%F0%9F%A7%A9.png' }));
    const output = patchExportSource(source, patches);
    let rebuilt = output;
    // Reverse the exact local changes; byte-for-byte remainder must match, including unknown syntax.
    const delta = patches[0]!.value.length - url.length;
    for (let n = patches.length - 1; n >= 0; n--) { const p = patches[n]!; const start = p.start + delta * n; rebuilt = rebuilt.slice(0, start) + url + rebuilt.slice(start + p.value.length); }
    expect(rebuilt).toBe(source);
    expect(output).toContain(`\`${url}\``); expect(output).toContain(`data-src="${url}"`);
  });
  it.each(['[a](foo\\(bar\\).txt)', '[a](<中 文🧩.txt>)', '[a](https://x.invalid/a?x=1&amp;y=2)', '[a](foo(bar).txt "title")', '[`a]` b](file.txt)', '[x]: <中 文.txt> "title"\n\n[x]'])('locates decoded target token: %s', source => {
    const targets = analyzeMarkdown(source).exportTargets!; expect(targets.rejected).toBe(0); expect(targets.targets).toHaveLength(1);
    expect(source.slice(targets.targets[0]!.start, targets.targets[0]!.end)).toBe(targets.targets[0]!.raw);
  });
  it('rejects overlapping patches', () => expect(() => patchExportSource('12345', [{ start: 0, end: 3, value: 'a' }, { start: 2, end: 4, value: 'b' }])).toThrow());
  it('preserves unsupported footnote definitions as opaque source', () => {
    const source = `[^x]: ${url}\n\n[^x]`;
    expect(analyzeMarkdown(source).exportTargets!.targets).toEqual([]);
  });
  it.each(['\ufeff', '\ufeff\ufeff'])('restores parser offsets after a source FEFF prefix %j', prefix => {
    const source = `${prefix}   [首行](${url})  \r\n🧩 ![图](<${url}>)\r\n\r\n[共用]: ${url}\r\n\r\n[附件][共用]\r\n\`${url}\`\r\n`;
    const analysis = analyzeMarkdown(source);
    const targets = analysis.exportTargets!;
    expect(targets.rejected).toBe(0); expect(targets.targets).toHaveLength(3);
    targets.targets.forEach(t => expect(source.slice(t.start, t.end)).toBe(url));
    const replacement = '%E4%B8%AD%20%F0%9F%A7%A9.png';
    const output = patchExportSource(source, targets.targets.map(t => ({ ...t, value: replacement })));
    const expected = `${prefix}   [首行](${replacement})  \r\n🧩 ![图](<${replacement}>)\r\n\r\n[共用]: ${replacement}\r\n\r\n[附件][共用]\r\n\`${url}\`\r\n`;
    expect(new TextEncoder().encode(output)).toEqual(new TextEncoder().encode(expected));
    expect(analysis.ast.children[0]!.type).toBe('paragraph');
  });
});
function setup() {
  let captured = { noteId: id, projectId: null, version: 7, revision: 2, title: 'metadata', source: '# different H1  \r\n', bom: true, eol: 'crlf' as const, status: '保存失败草稿' };
  let receipt: ExportResult | null = null;
  const result = (state: ExportResult['state']): ExportResult => ({ state, name: 'output', issues: [], files: [{ name: 'document.md', sha256: 'hash', size: 22 }], completed: 1 });
  const files: ExportFiles = {
    analyze: vi.fn(async s => analyzeMarkdown(s.source).exportTargets!),
    select: vi.fn(async () => receipt = result('authorized')),
    prepare: vi.fn(async () => receipt = result('ready')),
    publish: vi.fn(async () => receipt = result('published')),
    inspect: vi.fn(async () => receipt),
    cancel: vi.fn(async () => { if (receipt && !['published', 'partial'].includes(receipt.state)) receipt = result('cancelled'); }),
    release: vi.fn(async () => { receipt = null; }),
  };
  const store = createDocumentExport(() => captured, () => false, files);
  return { store, files, result, change: () => { captured = { ...captured, noteId: crypto.randomUUID(), source: 'later draft', version: 8 }; }, set: (r: ExportResult) => { receipt = r; } };
}
describe('T9 fixed snapshot, publication and reconciliation', () => {
  it('does not recapture after edit/switch or failure and retains original request identity', async () => {
    const { store, files, change } = setup(); vi.mocked(files.prepare).mockRejectedValueOnce(new Error('disk failure'));
    await store.getState().start('markdown'); const snapshot = store.getState().snapshot;
    change(); await store.getState().retry();
    expect(store.getState().snapshot).toBe(snapshot); expect(snapshot).toMatchObject({ source: '# different H1  \r\n', version: 7 });
    expect(files.select).toHaveBeenCalledTimes(1); expect(files.prepare).toHaveBeenNthCalledWith(2, snapshot!.id);
    expect(Object.isFrozen(snapshot)).toBe(true);
  });
  it('reconciles a lost publication response before retry and never creates a duplicate', async () => {
    const { store, files, result, set } = setup();
    vi.mocked(files.publish).mockImplementationOnce(async () => { set(result('published')); throw new Error('lost response'); });
    await store.getState().start('markdown'); await store.getState().publish(false); await store.getState().retry();
    expect(store.getState().phase).toBe('published'); expect(files.publish).toHaveBeenCalledTimes(1); expect(files.select).toHaveBeenCalledTimes(1);
  });
  it('blocks close and cancellation success when publication cannot be confirmed', async () => {
    const { store, files } = setup(); await store.getState().start('markdown');
    vi.mocked(files.publish).mockRejectedValue(new Error('connection lost')); vi.mocked(files.inspect).mockRejectedValue(new Error('unavailable')); vi.mocked(files.cancel).mockRejectedValue(new Error('unknown'));
    await store.getState().publish(false); expect(store.getState().phase).toBe('unknown');
    expect(await store.getState().flush()).toBe(false); expect(files.release).not.toHaveBeenCalled();
  });
  it('requires explicit partial confirmation and keeps the decision for fixed retries', async () => {
    const { store, files, result, set } = setup();
    vi.mocked(files.prepare).mockImplementation(async () => { const r = { ...result('ready'), issues: [{ reason: 'missing' }] }; set(r); return r; });
    await store.getState().start('bundle'); await store.getState().publish(false); expect(files.publish).not.toHaveBeenCalled();
    vi.mocked(files.publish).mockRejectedValueOnce(new Error('failed before publish'));
    await store.getState().publish(true); await store.getState().retry();
    expect(vi.mocked(files.publish).mock.calls.map(c => c[1])).toEqual([true, true]);
  });
  it('waits for in-flight staging before cancel, then cleans only that operation', async () => {
    const { store, files, result, set } = setup(); let finish!: () => void;
    vi.mocked(files.prepare).mockImplementationOnce(async () => { await new Promise<void>(r => { finish = r; }); const ready = result('ready'); set(ready); return ready; });
    const pending = store.getState().start('markdown'); await vi.waitFor(() => expect(files.prepare).toHaveBeenCalled());
    const cancelling = store.getState().cancel(); expect(files.cancel).not.toHaveBeenCalled(); finish(); await pending; await cancelling;
    expect(store.getState().phase).toBe('cancelled'); expect(files.publish).not.toHaveBeenCalled();
  });
  it('composition prevents capture and native authorization', async () => {
    const { store, files } = setup(); store.getState().setGuard(() => false); await store.getState().start('markdown');
    expect(store.getState().snapshot).toBeNull(); expect(files.select).not.toHaveBeenCalled();
  });
  it('native picker cancel has no writes and no resource reads', async () => {
    const { store, files } = setup(); vi.mocked(files.select).mockResolvedValueOnce(null); await store.getState().start('markdown');
    expect(store.getState().phase).toBe('cancelled'); expect(files.prepare).not.toHaveBeenCalled(); expect(files.analyze).not.toHaveBeenCalled();
  });
  it('enforces the UTF-8 body budget before parsing or native authorization', async () => {
    const { files } = setup();
    const store = createDocumentExport(() => ({ noteId: id, projectId: null, version: 1, revision: 1, title: 'large', source: '中'.repeat(1_333_334), bom: false, eol: 'lf', status: '草稿' }), () => false, files);
    await store.getState().start('bundle');
    expect(store.getState().error).toContain('4 MB'); expect(files.analyze).not.toHaveBeenCalled(); expect(files.select).not.toHaveBeenCalled();
  });
});
