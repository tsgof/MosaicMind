import { describe, expect, it, vi } from 'vitest';
import { computeLayout, type LayoutInput } from './layout';
import { LayoutClient } from './layoutClient';
function fixture(n: number): LayoutInput {
  return {
    mapId: 'map',
    sessionId: 'session',
    localVersion: 4,
    requestId: 3,
    measurementVersion: 2,
    layout: 'bilateral',
    gap: 32,
    topics: Array.from({ length: n }, (_, i) => ({
      id: String(i),
      parentId: i ? String(Math.floor((i - 1) / 4)) : null,
      order: i ? (i - 1) % 4 : 0,
      side: 'auto',
      x: 0,
      y: 0,
      locked: false,
      collapsed: false,
      width: 100 + (i % 5) * 40,
      height: 44 + (i % 4) * 20,
    })),
  };
}
describe('bounded versioned layout', () => {
  it('lays out varied dimensions without topic overlap', () => {
    const input = fixture(500),
      result = computeLayout(input);
    expect(result.positions).toHaveLength(500);
    for (let i = 0; i < result.positions.length; i++)
      for (let j = i + 1; j < result.positions.length; j++) {
        const a = result.positions[i]!,
          b = result.positions[j]!;
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(
          true,
        );
      }
  });
  it('hides collapsed descendants without pruning the authoritative graph and protects locked positions', () => {
    const input = fixture(50);
    input.topics[1]!.collapsed = true;
    input.topics[2]!.locked = true;
    input.topics[2]!.x = 123;
    input.topics[2]!.y = 456;
    const result = computeLayout(input);
    expect(result.positions.length).toBeLessThan(50);
    expect(result.positions.find((p) => p.id === '1')!.descendants).toBeGreaterThan(0);
    expect(result.positions.find((p) => p.id === '2')).toMatchObject({ x: 123, y: 456 });
    expect(input.topics).toHaveLength(50);
  });
  it('keeps free positions and latest-only queue; rejects stale metadata and cancels workers', async () => {
    const workers: FakeWorker[] = [];
    class FakeWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() {
        workers.push(this);
      }
    }
    vi.stubGlobal('Worker', FakeWorker);
    try {
      const client = new LayoutClient(),
        input = fixture(3);
      input.layout = 'free';
      input.topics[1]!.x = 777;
      expect(computeLayout(input).positions.find((p) => p.id === '1')!.x).toBe(777);
      const a = client.request(input),
        b = client.request({ ...input, localVersion: 5 }),
        c = client.request({ ...input, localVersion: 6 });
      expect(await b).toBeNull();
      const w = workers[0]!;
      w.onmessage!({ data: { result: computeLayout({ ...input, requestId: 1 }) } } as MessageEvent);
      expect(await a).toBeNull();
      expect(w.postMessage).toHaveBeenCalledTimes(2);
      w.onmessage!({ data: { result: computeLayout({ ...input, localVersion: 6, requestId: 3 }) } } as MessageEvent);
      expect((await c)!.localVersion).toBe(6);
      const d = client.request(input);
      client.cancel();
      expect(await d).toBeNull();
      expect(w.terminate).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('avoids fixed obstacles and the automatic topics displaced by them', () => {
    const input = fixture(80);
    input.topics[2] = { ...input.topics[2]!, locked: true, x: 200, y: 0 };
    const positions = computeLayout(input).positions;
    expect(positions.find((p) => p.id === '2')).toMatchObject({ x: 200, y: 0 });
    for (let i = 0; i < positions.length; i++)
      for (let j = i + 1; j < positions.length; j++) {
        const a = positions[i]!,
          b = positions[j]!;
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(
          true,
        );
      }
  });
});
