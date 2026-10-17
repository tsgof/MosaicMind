import type { MarkdownParseRequest, MarkdownParseResult } from './markdownPipeline';

export function createMarkdownAnalyzer() {
  const worker = new Worker(new URL('./markdownPreview.worker.ts', import.meta.url), { type: 'module' });
  let sequence = 0;
  const pending = new Map<number, { resolve(result: MarkdownParseResult): void; reject(error: Error): void }>();
  let failure: Error | null = null;
  const fail = (error: Error) => {
    failure = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  worker.onmessage = (event: MessageEvent<MarkdownParseResult & { requestId: number; error?: string }>) => {
    const request = pending.get(event.data.requestId);
    if (!request) return;
    pending.delete(event.data.requestId);
    if (event.data.error !== undefined) request.reject(new Error(event.data.error));
    else request.resolve(event.data);
  };
  worker.onerror = event => { event.preventDefault(); fail(new Error(event.message || 'Markdown 解析 Worker 启动或运行失败')); };
  worker.onmessageerror = () => fail(new Error('Markdown 解析结果无法读取'));
  return {
    analyze(request: MarkdownParseRequest): Promise<MarkdownParseResult> {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const requestId = ++sequence;
        pending.set(requestId, { resolve, reject });
        try { worker.postMessage({ ...request, requestId }); }
        catch (error) { pending.delete(requestId); reject(error); }
      });
    },
    dispose() { worker.terminate(); fail(new Error('预览会话已关闭')); },
  };
}
