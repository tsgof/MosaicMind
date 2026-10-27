import type { Point, relationGeometry } from './relationships';
export interface RelationViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface VisibleRelationPath {
  path: string;
  offset: number;
  start: boolean;
  end: boolean;
}
// Clip the shared scene geometry before SVG stroke expansion. Very long dashed paths
// otherwise rasterize thousands of invisible dashes on every caret repaint in WebView2.
export function visibleRelationPaths(
  geometry: ReturnType<typeof relationGeometry>,
  box: RelationViewport,
): VisibleRelationPath[] {
  const points = geometry.bounds;
  const curve = points.length === 3;
  const result: VisibleRelationPath[] = [];
  let prefix = 0;
  const pieces = curve ? [points] : points.slice(1).map((p, i) => [points[i]!, p]);
  for (const [index, piece] of pieces.entries()) {
    const from = piece[0]!,
      to = piece.at(-1)!;
    const control = curve ? piece[1]! : from;
    const coefficient = (axis: 'x' | 'y') =>
      curve
        ? [from[axis] - 2 * control[axis] + to[axis], 2 * (control[axis] - from[axis]), from[axis]]
        : [0, to[axis] - from[axis], from[axis]];
    const [ax, bx, cx] = coefficient('x') as [number, number, number];
    const [ay, by, cy] = coefficient('y') as [number, number, number];
    const at = (t: number): Point => ({ x: (ax * t + bx) * t + cx, y: (ay * t + by) * t + cy });
    const length = (t: number) => {
      if (!curve) return Math.hypot(bx, by) * t;
      // Only the dash phase uses quadrature; the clipped quadratic itself is exact.
      let sum = 0;
      for (let i = 0; i < 32; i++) {
        const u = ((i + 0.5) * t) / 32;
        sum += Math.hypot(2 * ax * u + bx, 2 * ay * u + by);
      }
      return (sum * t) / 32;
    };
    const cuts = [0, 1];
    for (const [a, b, c, min, max] of [
      [ax, bx, cx, box.x, box.x + box.width],
      [ay, by, cy, box.y, box.y + box.height],
    ] as [number, number, number, number, number][]) {
      for (const boundary of [min, max]) {
        if (Math.abs(a) < 1e-12) {
          if (Math.abs(b) > 1e-12) cuts.push((boundary - c) / b);
        } else {
          const discriminant = b * b - 4 * a * (c - boundary);
          if (discriminant >= 0) {
            const root = Math.sqrt(discriminant);
            cuts.push((-b - root) / (2 * a), (-b + root) / (2 * a));
          }
        }
      }
    }
    const sorted = [...new Set(cuts.filter((t) => t >= 0 && t <= 1))].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      const lo = sorted[i - 1]!,
        hi = sorted[i]!;
      const mid = at((lo + hi) / 2);
      if (hi - lo < 1e-12 || mid.x < box.x || mid.x > box.x + box.width || mid.y < box.y || mid.y > box.y + box.height)
        continue;
      const a = at(lo),
        b = at(hi);
      const q = { x: a.x + ((2 * ax * lo + bx) * (hi - lo)) / 2, y: a.y + ((2 * ay * lo + by) * (hi - lo)) / 2 };
      result.push({
        path: `M${a.x},${a.y} ${curve ? `Q${q.x},${q.y} ` : 'L'}${b.x},${b.y}`,
        offset: prefix + length(lo),
        start: index === 0 && lo === 0,
        end: index === pieces.length - 1 && hi === 1,
      });
    }
    prefix += length(1);
  }
  return result;
}
