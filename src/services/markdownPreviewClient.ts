import type { MarkdownParseRequest, MarkdownParseResult } from './markdownPipeline';
import { decodeMarkdownAnalysis, type MarkdownWorkerMessage } from './markdownTransport';

export interface MarkdownAnalyzer {
  analyze(request: MarkdownParseRequest, isCurrent?: () => boolean): Promise<MarkdownParseResult>;
  diagnostics?(): { active: number; queued: number };
  dispose(): void;
}
export function createMarkdownAnalyzer(options: { latest?: boolean } = {}): MarkdownAnalyzer {
  const worker = new Worker(new URL('./markdownPreview.worker.ts', import.meta.url), { type: 'module' });
  let sequence = 0;
  const pending = new Map<number, { resolve(result: MarkdownParseResult): void; reject(error: Error): void; isCurrent?: (() => boolean) | undefined }>();
  let failure: Error | null = null;
  let queued: { request: MarkdownParseRequest; resolve(result: MarkdownParseResult): void; reject(error: Error): void; isCurrent?: (() => boolean) | undefined } | null = null;
  const post = (request: MarkdownParseRequest, resolve: (result: MarkdownParseResult) => void, reject: (error: Error) => void, isCurrent?: () => boolean) => {
    const requestId = ++sequence;
    pending.set(requestId, { resolve, reject, isCurrent });
    try { worker.postMessage({ ...request, requestId }); }
    catch (error) { pending.delete(requestId); reject(error instanceof Error ? error : new Error(String(error))); }
  };
  const fail = (error: Error) => {
    failure = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    queued?.reject(error); queued = null;
  };
  worker.onmessage = (event: MessageEvent<MarkdownWorkerMessage>) => {
    const request = pending.get(event.data.requestId);
    if (!request) return;
    pending.delete(event.data.requestId);
    if ('error' in event.data) request.reject(new Error(event.data.error));
    else {
      try {
        // Reuse the view's session/version guard BEFORE allocating an obsolete
        // AST/HAST. It can already be stale while the next debounce is pending.
        // Independent complete consumers never enable latest-only semantics.
        if (options.latest && (queued || request.isCurrent?.() === false)) {
          request.reject(new DOMException('较新的预览已替代此任务', 'AbortError'));
        } else {
          const start = performance.now(), analysis = decodeMarkdownAnalysis(event.data.analysisJson);
          analysis.timings = { ...event.data.timings, decodeMs: performance.now() - start };
          request.resolve({ noteId: event.data.noteId, localVersion: event.data.localVersion, analysis });
        }
      } catch { request.reject(new Error('Markdown 解析结果无法解码')); }
    }
    if (queued) { const next = queued; queued = null; post(next.request, next.resolve, next.reject, next.isCurrent); }
  };
  worker.onerror = event => { event.preventDefault(); fail(new Error(event.message || 'Markdown 解析 Worker 启动或运行失败')); };
  worker.onmessageerror = () => fail(new Error('Markdown 解析结果无法读取'));
  return {
    analyze(request: MarkdownParseRequest, isCurrent?: () => boolean): Promise<MarkdownParseResult> {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        if (options.latest && pending.size) {
          queued?.reject(new DOMException('较新的预览已替代此任务', 'AbortError'));
          queued = { request, resolve, reject, isCurrent };
        } else if (pending.size >= 8) reject(new Error('Markdown 完整解析任务已满，请等待当前任务完成。'));
        else post(request, resolve, reject, isCurrent);
      });
    },
    diagnostics: () => ({ active: pending.size, queued: queued ? 1 : 0 }),
    dispose() { worker.terminate(); fail(new Error('预览会话已关闭')); },
  };
}
