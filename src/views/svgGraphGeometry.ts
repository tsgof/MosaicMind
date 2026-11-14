import type Graph from 'graphology';
import { Camera } from 'sigma';
import { createNormalizationFunction, matrixFromCamera, multiplyVec2 } from 'sigma/utils';

export type GraphPoint = { x: number; y: number };
export type GraphCameraState = ReturnType<Camera['getState']>;

/** Reuse the pinned Sigma camera/normalization mathematics, without creating
 * its WebGL renderer. Graphology remains the sole positioned graph model. */
export class SvgGraphGeometry {
  readonly camera = new Camera();
  width = 1;
  height = 1;
  private dimensions = { width: 1, height: 1 };
  private normalize = createNormalizationFunction({ x: [0, 1], y: [0, 1] });
  private matrix = matrixFromCamera(this.camera.getState(), this, this.dimensions, 30);

  update(graph: Graph, root: HTMLElement) {
    this.width = Math.max(1, root.clientWidth);
    this.height = Math.max(1, root.clientHeight);
    const x: number[] = [], y: number[] = [];
    graph.forEachNode((_id, attrs) => { x.push(attrs.x as number); y.push(attrs.y as number); });
    const extent = { x: [Math.min(...x), Math.max(...x)] as [number, number], y: [Math.min(...y), Math.max(...y)] as [number, number] };
    if (!graph.order) { extent.x = [0, 1]; extent.y = [0, 1]; }
    this.dimensions = { width: extent.x[1] - extent.x[0] || 1, height: extent.y[1] - extent.y[0] || 1 };
    this.normalize = createNormalizationFunction(extent);
    this.updateCamera();
  }

  updateCamera() { this.matrix = matrixFromCamera(this.camera.getState(), this, this.dimensions, 30); }

  project(point: GraphPoint): GraphPoint {
    const result = multiplyVec2(this.matrix, this.normalize(point));
    return { x: (1 + result.x) * this.width / 2, y: (1 - result.y) * this.height / 2 };
  }

  framed(point: GraphPoint, state = this.camera.getState()): GraphPoint {
    return multiplyVec2(matrixFromCamera(state, this, this.dimensions, 30, true), { x: point.x / this.width * 2 - 1, y: 1 - point.y / this.height * 2 });
  }

  anchored(point: GraphPoint, next: GraphCameraState): GraphCameraState {
    const before = this.framed(point), after = this.framed(point, next);
    return { ...next, x: next.x + before.x - after.x, y: next.y + before.y - after.y };
  }
}
