import { describe, expect, it } from 'vitest';
import { visibleRelationPaths } from './relationViewport';
import { relationGeometry, type Point } from './relationships';
const box = { x: 0, y: 0, width: 100, height: 100 };
const geometry = (bounds: Point[]) => ({ bounds, path: 'original', label: { x: 50, y: 50 } });
describe('viewport stroke clipping from shared relation geometry', () => {
  it('bounds a million-pixel dashed line, preserves phase and suppresses false endpoint arrows', () => {
    const source = geometry([
      { x: -1e6, y: 50 },
      { x: 1e6, y: 50 },
    ]);
    expect(visibleRelationPaths(source, box)).toEqual([
      { path: 'M0,50 L100,50', offset: 1e6, start: false, end: false },
    ]);
    expect(source.path).toBe('original');
  });
  it('retains real endpoints and excludes paths outside the viewport', () => {
    expect(
      visibleRelationPaths(
        geometry([
          { x: 10, y: 20 },
          { x: 30, y: 40 },
        ]),
        box,
      )[0],
    ).toMatchObject({ start: true, end: true, offset: 0 });
    expect(
      visibleRelationPaths(
        geometry([
          { x: -10, y: -10 },
          { x: -2, y: -2 },
        ]),
        box,
      ),
    ).toEqual([]);
    expect(
      visibleRelationPaths(
        geometry([
          { x: 20, y: -200 },
          { x: 20, y: 60 },
        ]),
        box,
      )[0],
    ).toMatchObject({ path: 'M20,0 L20,60', start: false, end: true });
  });
  it('clips elbow segments without joining across an invisible corner', () => {
    const parts = visibleRelationPaths(
      geometry([
        { x: -100, y: 20 },
        { x: 50, y: 20 },
        { x: 50, y: 80 },
        { x: 200, y: 80 },
      ]),
      box,
    );
    expect(parts.map((p) => p.path)).toEqual(['M0,20 L50,20', 'M50,20 L50,80', 'M50,80 L100,80']);
    expect(parts.map((p) => p.offset)).toEqual([100, 150, 210]);
  });
  it('keeps the exact quadratic shape at clipped parameters and supports re-entry', () => {
    const original = geometry([
      { x: 0, y: 0 },
      { x: 50, y: 200 },
      { x: 100, y: 0 },
    ]);
    const parts = visibleRelationPaths(original, { ...box, height: 50 });
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ start: true, end: false });
    expect(parts[1]).toMatchObject({ start: false, end: true });
    for (const part of parts) {
      const numbers = part.path.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)!.map(Number);
      const [x, y, qx, qy, ex, ey] = numbers as [number, number, number, number, number, number];
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const px = (1 - t) ** 2 * x + 2 * (1 - t) * t * qx + t * t * ex;
        const py = (1 - t) ** 2 * y + 2 * (1 - t) * t * qy + t * t * ey;
        expect(py).toBeCloseTo(4 * px * (1 - px / 100), 8);
        expect(py).toBeLessThanOrEqual(50.000001);
      }
    }
  });
  it.each(['straight', 'curve', 'elbow'] as const)('uses the actual %s scene endpoints', (kind) => {
    const source = relationGeometry(
      { routing: { kind, bend: 20 } } as Parameters<typeof relationGeometry>[0],
      { x: 10, y: 10, width: 10, height: 10 },
      { x: 60, y: 60, width: 10, height: 10 },
    );
    const parts = visibleRelationPaths(source, box);
    expect(parts[0]!.start).toBe(true);
    expect(parts.at(-1)!.end).toBe(true);
  });
});
