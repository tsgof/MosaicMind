import { useLayoutEffect, useRef } from 'react';
import { observeVectorLayout } from './vectorLayoutObservers';
import './vectorButtonFrame.css';
import './vectorBox.css';
import { createBoxShadows, parseBoxShadows } from './vectorBoxShadows';

const ns = 'http://www.w3.org/2000/svg';

/** Existing CSS is the style source; only SVG paints borders and focus rings.
 * Native button semantics, geometry and all events remain on the same node. */
export function useVectorFrame<T extends HTMLElement>(kind: 'button' | 'box') {
  const button = useRef<T>(null);
  useLayoutEffect(() => {
    const node = button.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const layer = document.createElementNS(ns, 'svg');
    layer.classList.add(`vector-${kind}-frame`);
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('focusable', 'false');
    const surface = document.createElementNS(ns, 'svg');
    surface.classList.add(`vector-${kind}-css-surface`);
    surface.setAttribute('aria-hidden', 'true');
    surface.setAttribute('focusable', 'false');
    node.prepend(surface);
    node.prepend(layer);
    let frame = 0,
      disposed = false;
    const paint = () => {
      if (disposed || !node.isConnected) return;
      node.removeAttribute('data-vector-frame');
      node.removeAttribute('data-vector-color-surface');
      node.removeAttribute('data-vector-shadow');
      const css = getComputedStyle(node);
      const clipped = css.overflowX !== 'visible' || css.overflowY !== 'visible';
      // Absolute descendants participate in scroll overflow. Keep the paint
      // viewport inside the scrollport; native outer edges remain until the
      // scroll container gets an external SVG frame.
      const width = clipped ? node.clientWidth : node.offsetWidth,
        height = clipped ? node.clientHeight : node.offsetHeight;
      const radius = Number.parseFloat(css.borderTopLeftRadius) || 0;
      const edges = ['Top', 'Right', 'Bottom', 'Left'].map((side) => ({
        width: Number.parseFloat(css.getPropertyValue(`border-${side.toLowerCase()}-width`)) || 0,
        color: css.getPropertyValue(`border-${side.toLowerCase()}-color`),
        style: css.getPropertyValue(`border-${side.toLowerCase()}-style`),
      }));
      for (const paint of [layer, surface]) {
        paint.style.left = `${node.scrollLeft - (clipped ? 0 : edges[3]!.width)}px`;
        paint.style.top = `${node.scrollTop - (clipped ? 0 : edges[0]!.width)}px`;
      }
      const outline = {
        width: Number.parseFloat(css.outlineWidth) || 0,
        offset: Number.parseFloat(css.outlineOffset) || 0,
        color: css.outlineColor,
        style: css.outlineStyle,
      };
      const shadows = parseBoxShadows(css.boxShadow);
      // A child SVG cannot draw an outer shadow beyond its own overflow clip.
      // Keep that CSS source active until its external surface is adapted.
      const shadowSupported =
        shadows !== null &&
        ((css.overflowX === 'visible' && css.overflowY === 'visible') || shadows.every((shadow) => shadow.inset));
      const colorSurface = css.backgroundImage === 'none' && (shadowSupported || !css.boxShadow.includes('inset'));
      const background = css.backgroundColor;
      const pieces: SVGElement[] = [];
      const rect = (x: number, y: number, w: number, h: number, r: number, color: string, stroke: number) => {
        const shape = document.createElementNS(ns, 'rect');
        for (const [key, value] of Object.entries({
          x,
          y,
          width: Math.max(0, w),
          height: Math.max(0, h),
          rx: r,
          fill: 'none',
          stroke: color,
          'stroke-width': stroke,
        }))
          shape.setAttribute(key, String(value));
        return shape;
      };
      if (
        edges.every(
          (edge) => edge.width === edges[0]!.width && edge.color === edges[0]!.color && edge.style === edges[0]!.style,
        )
      ) {
        const edge = edges[0]!;
        if (edge.width && edge.style !== 'none') {
          const shape = rect(
            edge.width / 2,
            edge.width / 2,
            width - edge.width,
            height - edge.width,
            Math.max(0, radius - edge.width / 2),
            edge.color,
            edge.width,
          );
          if (edge.style === 'dashed' || edge.style === 'dotted')
            shape.setAttribute(
              'stroke-dasharray',
              edge.style === 'dotted' ? `${edge.width} ${edge.width * 2}` : `${edge.width * 3} ${edge.width * 2}`,
            );
          pieces.push(shape);
        }
      } else {
        const points = [
          [0, edges[0]!.width / 2, width, edges[0]!.width / 2],
          [width - edges[1]!.width / 2, 0, width - edges[1]!.width / 2, height],
          [0, height - edges[2]!.width / 2, width, height - edges[2]!.width / 2],
          [edges[3]!.width / 2, 0, edges[3]!.width / 2, height],
        ];
        edges.forEach((edge, index) => {
          if (!edge.width || edge.style === 'none') return;
          const line = document.createElementNS(ns, 'line');
          const coordinates = points[index]!;
          ['x1', 'y1', 'x2', 'y2'].forEach((name, i) => line.setAttribute(name, String(coordinates[i])));
          line.setAttribute('stroke', edge.color);
          line.setAttribute('stroke-width', String(edge.width));
          pieces.push(line);
        });
      }
      if (outline.width && outline.style !== 'none') {
        const outset = outline.offset + outline.width / 2;
        pieces.push(
          rect(
            -outset,
            -outset,
            width + outset * 2,
            height + outset * 2,
            radius + outset,
            outline.color,
            outline.width,
          ),
        );
      }
      layer.setAttribute('width', String(width));
      layer.setAttribute('height', String(height));
      layer.replaceChildren(...(clipped ? [] : pieces));
      surface.setAttribute('width', String(width));
      surface.setAttribute('height', String(height));
      const shadowPaint = shadowSupported && shadows ? createBoxShadows(shadows, width, height, radius) : null;
      if (colorSurface) {
        const shape = rect(0, 0, width, height, radius, 'none', 0);
        shape.setAttribute('fill', background);
        surface.replaceChildren(
          ...(shadowPaint ? [shadowPaint.defs, shadowPaint.outer, shape, shadowPaint.inner] : [shape]),
        );
        node.dataset.vectorColorSurface = 'true';
      } else if (shadowPaint && !shadows?.some((shadow) => shadow.inset)) {
        surface.replaceChildren(shadowPaint.defs, shadowPaint.outer);
      } else surface.replaceChildren();
      if (shadowPaint && (colorSurface || !shadows?.some((shadow) => shadow.inset))) node.dataset.vectorShadow = 'true';
      if (!clipped) node.dataset.vectorFrame = 'true';
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    };
    const events = [
      'pointerenter',
      'pointerleave',
      'pointerdown',
      'pointerup',
      'focus',
      'blur',
      'keydown',
      'keyup',
      'scroll',
    ] as const;
    events.forEach((event) => node.addEventListener(event, schedule, true));
    const resize = new ResizeObserver(schedule);
    resize.observe(node);
    const attributes = new MutationObserver(schedule);
    attributes.observe(node, {
      attributes: true,
      attributeFilter: ['class', 'style', 'disabled', 'aria-pressed', 'aria-selected', 'aria-expanded'],
    });
    const unobserve = observeVectorLayout(schedule);
    paint();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      attributes.disconnect();
      unobserve();
      events.forEach((event) => node.removeEventListener(event, schedule, true));
      node.removeAttribute('data-vector-frame');
      node.removeAttribute('data-vector-color-surface');
      node.removeAttribute('data-vector-shadow');
      layer.remove();
      surface.remove();
    };
  }, [kind]);
  return button;
}
