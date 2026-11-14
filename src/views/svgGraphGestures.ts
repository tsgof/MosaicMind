import type { GraphPoint, SvgGraphGeometry } from './svgGraphGeometry';

/** Native pointer capture, pinch and wheel adapt only camera coordinates.
 * Entity/relation actions remain with the caller's existing event handlers. */
export function svgGraphGestures(root: SVGSVGElement, geometry: SvgGraphGeometry) {
  const points = new Map<number, GraphPoint>();
  const origins = new Map<number, GraphPoint>();
  let moved = false;
  const local = (event: { clientX: number; clientY: number }) => {
    const box = root.getBoundingClientRect();
    return { x: (event.clientX - box.left) * geometry.width / box.width, y: (event.clientY - box.top) * geometry.height / box.height };
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || event.defaultPrevented) return;
    points.set(event.pointerId, local(event)); origins.set(event.pointerId, local(event)); moved = false;
    (event.target instanceof Element ? event.target : root).setPointerCapture(event.pointerId);
    geometry.camera.cancelAnimation();
  };
  const move = (event: PointerEvent) => {
    const previous = points.get(event.pointerId);
    if (!previous) return;
    const next = local(event);
    const origin = origins.get(event.pointerId)!;
    if (Math.hypot(next.x - origin.x, next.y - origin.y) > 2) moved = true;
    const state = geometry.camera.getState();
    const other = [...points.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const distance = Math.hypot(previous.x - other.x, previous.y - other.y), updated = Math.hypot(next.x - other.x, next.y - other.y);
      if (distance > 0 && updated > 0) {
        const center = { x: (next.x + other.x) / 2, y: (next.y + other.y) / 2 };
        const angle = Math.atan2(next.y - other.y, next.x - other.x) - Math.atan2(previous.y - other.y, previous.x - other.x);
        geometry.camera.setState(geometry.anchored(center, { ...state, ratio: geometry.camera.getBoundedRatio(state.ratio * distance / updated), angle: state.angle + angle }));
      }
    } else {
      const from = geometry.framed(previous), to = geometry.framed(next);
      geometry.camera.setState({ x: state.x + from.x - to.x, y: state.y + from.y - to.y });
    }
    points.set(event.pointerId, next);
  };
  const up = (event: PointerEvent) => {
    points.delete(event.pointerId);
    origins.delete(event.pointerId);
    const target = event.target instanceof Element ? event.target : root;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  };
  const click = (event: MouseEvent) => { if (moved) { event.stopImmediatePropagation(); moved = false; } };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    geometry.camera.cancelAnimation();
    const state = geometry.camera.getState(), factor = Math.exp(Math.max(-1, Math.min(1, event.deltaY / 500)));
    geometry.camera.setState(geometry.anchored(local(event), { ...state, ratio: geometry.camera.getBoundedRatio(state.ratio * factor) }));
  };
  const doubleClick = (event: MouseEvent) => {
    if ((event.target as Element).closest('[role="button"]')) return;
    const state = geometry.camera.getState();
    void geometry.camera.animate(geometry.anchored(local(event), { ...state, ratio: geometry.camera.getBoundedRatio(state.ratio / 1.5) }), { duration: 180 });
  };
  root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  root.addEventListener('click', click, true); root.addEventListener('wheel', wheel, { passive: false }); root.addEventListener('dblclick', doubleClick);
  return () => {
    root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up); root.removeEventListener('pointercancel', up);
    root.removeEventListener('click', click, true); root.removeEventListener('wheel', wheel); root.removeEventListener('dblclick', doubleClick);
    points.clear(); origins.clear(); geometry.camera.cancelAnimation();
  };
}
