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
});
