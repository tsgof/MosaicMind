import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMarkdownAnalyzer } from './markdownPreviewClient';
import { analyzeMarkdown, type MarkdownParseRequest } from './markdownPipeline';

class FakeWorker {
  static latest: FakeWorker;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  sent: (MarkdownParseRequest & { requestId: number })[] = [];
  terminate = vi.fn();
  constructor() { FakeWorker.latest = this; }
  postMessage(request: MarkdownParseRequest & { requestId: number }) { this.sent.push(request); }
  reply(index: number, error?: string) {
    const request = this.sent[index]!;
    this.onmessage?.({ data: { ...request, ...(error ? { error } : { analysis: analyzeMarkdown(request.source) }) } } as MessageEvent);
  }
}
afterEach(() => vi.unstubAllGlobals());
describe('preview Worker protocol', () => {
  it('associates out-of-order responses with document/version requests', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const client = createMarkdownAnalyzer();
    const first = client.analyze({ noteId: 'one', localVersion: 1, source: '# one' });
    const second = client.analyze({ noteId: 'two', localVersion: 2, source: '# two' });
    FakeWorker.latest.reply(1); FakeWorker.latest.reply(0);
    expect(await second).toMatchObject({ noteId: 'two', localVersion: 2 });
    expect(await first).toMatchObject({ noteId: 'one', localVersion: 1 });
    client.dispose(); expect(FakeWorker.latest.terminate).toHaveBeenCalledOnce();
  });
  it('reports parser, startup and disposal errors without unresolved requests', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const client = createMarkdownAnalyzer();
    const failedParse = client.analyze({ noteId: 'one', localVersion: 1, source: '' });
    const parseAssertion = expect(failedParse).rejects.toThrow('parser failure');
    FakeWorker.latest.reply(0, 'parser failure'); await parseAssertion;
    const disposed = client.analyze({ noteId: 'one', localVersion: 2, source: '' });
    const disposeAssertion = expect(disposed).rejects.toThrow('会话已关闭');
    client.dispose(); await disposeAssertion;
    const next = createMarkdownAnalyzer();
    const startup = next.analyze({ noteId: 'two', localVersion: 0, source: '' });
    const startupAssertion = expect(startup).rejects.toThrow('CSP worker failed');
    FakeWorker.latest.onerror?.({ message: 'CSP worker failed', preventDefault: vi.fn() } as unknown as ErrorEvent);
    await startupAssertion;
    await expect(next.analyze({ noteId: 'two', localVersion: 1, source: '' })).rejects.toThrow('CSP worker failed');
    next.dispose();
  });
  it('bounds preview work to one running and one latest request, including stale failures', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const client = createMarkdownAnalyzer({ latest: true }), worker = FakeWorker.latest;
    const first = client.analyze({ noteId: 'old', localVersion: 0, source: '# old' });
    const firstError = expect(first).rejects.toThrow('old failure');
    const second = client.analyze({ noteId: 'old', localVersion: 1, source: '# replaced' });
    const cancelled = expect(second).rejects.toMatchObject({ name: 'AbortError' });
    const latest = client.analyze({ noteId: 'new', localVersion: 2, source: '# latest' });
    await cancelled;
    expect(worker.sent).toHaveLength(1); expect(client.diagnostics?.()).toEqual({ active: 1, queued: 1 });
    worker.reply(0, 'old failure'); await firstError;
    expect(worker.sent).toHaveLength(2); expect(worker.sent[1]?.source).toBe('# latest');
    worker.reply(1); expect(await latest).toMatchObject({ noteId: 'new', localVersion: 2 });
    expect(client.diagnostics?.()).toEqual({ active: 0, queued: 0 }); client.dispose();
  });
  it('does not starve complete export/backup consumers while preview requests are replaced', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const complete = createMarkdownAnalyzer(), fullWorker = FakeWorker.latest;
    const fixed = complete.analyze({ noteId: 'fixed', localVersion: 4, source: '# fixed', purpose: 'references' });
    const preview = createMarkdownAnalyzer({ latest: true }), previewWorker = FakeWorker.latest;
    const running = preview.analyze({ noteId: 'typing', localVersion: 0, source: '' });
    const cancelled = expect(running).rejects.toThrow('会话已关闭');
    for (let i = 1; i < 100; i++) void preview.analyze({ noteId: 'typing', localVersion: i, source: String(i) }).catch(() => undefined);
    fullWorker.reply(0); expect((await fixed).analysis.ast.children).toHaveLength(1);
    expect(previewWorker.sent).toHaveLength(1); preview.dispose(); await cancelled; complete.dispose();
  });
  it('rejects bounded complete-parse overload and releases both active and queued work on failure', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const client = createMarkdownAnalyzer(), worker = FakeWorker.latest;
    const requests = Array.from({ length: 8 }, (_, i) => client.analyze({ noteId: 'n', localVersion: i, source: '' }));
    const assertions = requests.map(request => expect(request).rejects.toThrow('会话已关闭'));
    await expect(client.analyze({ noteId: 'n', localVersion: 9, source: '' })).rejects.toThrow('任务已满');
    expect(worker.sent).toHaveLength(8); client.dispose(); await Promise.all(assertions);
  });
});
