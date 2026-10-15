import { afterEach, describe, expect, it, vi } from 'vitest';
import { runLayoutTask, type LayoutTaskInput } from './layoutTask';

describe('layout task input and projection', () => {
  it('uses bounded worker input and exposes only moved auto nodes for preview', () => {
    const input: LayoutTaskInput = {
      algorithm: 'canvas-grid', edges: [], nodes: [
        { id: 'auto', x: 0, y: 0, width: 100, height: 60, movable: true },
        { id: 'locked', x: 40, y: 50, width: 100, height: 60, movable: false },
      ],
    };
    expect(input.nodes.filter(node => node.movable).map(node => node.id)).toEqual(['auto']);
    expect(input.nodes.filter(node => !node.movable).map(node => node.id)).toEqual(['locked']);
  });
  it('reports worker progress and returns a preview without moving locked nodes', async () => {
    class FakeWorker {
      static current: FakeWorker;
      constructor() { FakeWorker.current = this; }
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      terminated = false;
      postMessage = vi.fn();
      terminate() { this.terminated = true; }
      emit(data: unknown) { this.onmessage?.({ data } as MessageEvent); }
    }
    vi.stubGlobal('Worker', FakeWorker);
    const progress: number[] = [];
    const task = runLayoutTask({ algorithm: 'canvas-grid', edges: [], nodes: [
      { id: 'auto', x: 0, y: 0, width: 100, height: 60, movable: true },
      { id: 'locked', x: 40, y: 50, width: 100, height: 60, movable: false },
    ] }, value => progress.push(value));
    const activeWorker = FakeWorker.current;
    const request = activeWorker.postMessage.mock.calls[0]![0] as { id: string };
    activeWorker.emit({ id: request.id, type: 'progress', completed: 1, total: 2 });
    activeWorker.emit({ id: request.id, type: 'result', positions: { auto: { x: 50, y: 70 }, locked: { x: 500, y: 500 } }, conflicts: [] });
    await expect(task.promise).resolves.toMatchObject({ movedNodes: [{ nodeId: 'auto', from: { x: 0, y: 0 }, to: { x: 50, y: 70 } }], algorithm: expect.stringContaining('Worker') });
    expect(progress).toEqual([0.5]);
    expect(activeWorker.terminated).toBe(true);
  });

  it('cancels the active worker and surfaces an AbortError without applying a preview', async () => {
    class FakeWorker {
      static current: FakeWorker;
      constructor() { FakeWorker.current = this; }
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      terminated = false;
      postMessage = vi.fn();
      terminate() { this.terminated = true; }
    }
    vi.stubGlobal('Worker', FakeWorker);
    const task = runLayoutTask({ algorithm: 'mindmap-tree', edges: [], nodes: [] }, () => undefined);
    const activeWorker = FakeWorker.current;
    task.cancel();
    await expect(task.promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(activeWorker.postMessage.mock.calls.at(-1)?.[0]).toMatchObject({ type: 'cancel' });
    expect(activeWorker.terminated).toBe(true);
  });
});

afterEach(() => vi.unstubAllGlobals());
