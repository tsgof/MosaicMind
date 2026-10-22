import type { LayoutInput, LayoutResult } from './layout';
type Task = { input: LayoutInput; resolve(result: LayoutResult | null): void; reject(error: Error): void };
export class LayoutClient {
  private worker: Worker | null = null;
  private running: Task | null = null;
  private latest: Task | null = null;
  private requestId = 0;
  request(input: Omit<LayoutInput, 'requestId'>): Promise<LayoutResult | null> {
    return new Promise((resolve, reject) => {
      const task = { input: { ...input, requestId: ++this.requestId }, resolve, reject };
      if (this.running) {
        this.latest?.resolve(null);
        this.latest = task;
      } else this.start(task);
    });
  }
  private start(task: Task) {
    if (!this.worker) {
      this.worker = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (event: MessageEvent<{ result?: LayoutResult; error?: string; requestId?: number }>) => {
        const running = this.running;
        this.running = null;
        if (running) {
          const result = event.data.result,
            expected = running.input;
          if (event.data.error) running.reject(Error(event.data.error));
          else if (
            result &&
            (['mapId', 'sessionId', 'localVersion', 'requestId', 'measurementVersion'] as const).every(
              (k) => result[k] === expected[k],
            ) &&
            !this.latest
          )
            running.resolve(result);
          else running.resolve(null);
        }
        const next = this.latest;
        this.latest = null;
        if (next) this.start(next);
      };
      this.worker.onerror = () => {
        this.running?.reject(Error('布局 Worker 失败，可重试。'));
        this.running = null;
        this.latest?.resolve(null);
        this.latest = null;
        this.worker?.terminate();
        this.worker = null;
      };
    }
    this.running = task;
    this.worker.postMessage(task.input);
  }
  cancel() {
    this.worker?.terminate();
    this.worker = null;
    this.running?.resolve(null);
    this.latest?.resolve(null);
    this.running = this.latest = null;
  }
}
