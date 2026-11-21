import { regexSearchLimit, type RegexSearchRequest, type RegexSearchResult } from './markdownRegex';

export function searchRegex(request: RegexSearchRequest, signal: AbortSignal): Promise<RegexSearchResult> {
  if (signal.aborted) return Promise.resolve({ kind: 'cancelled' });
  if (request.text.length > regexSearchLimit.text || request.pattern.length > regexSearchLimit.pattern)
    return Promise.resolve({ kind: 'limit' });
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./markdownRegex.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve({ kind: 'unavailable' });
      return;
    }
    const complete = (result: RegexSearchResult) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      resolve(result);
    };
    const cancel = () => complete({ kind: 'cancelled' });
    const timer = setTimeout(() => complete({ kind: 'timeout' }), regexSearchLimit.timeMs);
    signal.addEventListener('abort', cancel, { once: true });
    worker.addEventListener('message', (event: MessageEvent<RegexSearchResult>) => complete(event.data), {
      once: true,
    });
    worker.addEventListener(
      'error',
      (event) => {
        event.preventDefault();
        complete({ kind: 'unavailable' });
      },
      { once: true },
    );
    try {
      worker.postMessage(request);
    } catch {
      complete({ kind: 'unavailable' });
    }
  });
}
