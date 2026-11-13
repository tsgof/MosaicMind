import { useLayoutEffect, useRef, useState } from 'react';
import { observeVectorLayout } from './vectorLayoutObservers';

export interface VectorLine {
  text: string;
  x: number;
  y: number;
}

/** Reuse the browser's font shaping and line breaking, then paint those lines as SVG. */
export function useVectorLines(label: string, wrap: boolean) {
  const metrics = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState<{ label: string; lines: VectorLine[] }>({ label: '', lines: [] });
  useLayoutEffect(() => {
    const node = metrics.current;
    if (!node || !wrap) return;
    // Keep layout-only text outside the light DOM's text queries/accessibility tree.
    const shadow = node.shadowRoot ?? node.attachShadow({ mode: 'open' });
    const source = document.createTextNode(label);
    shadow.replaceChildren(source);
    let disposed = false;
    const measure = () => {
      if (disposed || !node.isConnected) return;
      const origin = node.getBoundingClientRect();
      if (!origin.width) return;
      const style = getComputedStyle(node);
      const scaleX = origin.width / (Number.parseFloat(style.width) || origin.width);
      const scaleY = origin.height / (Number.parseFloat(style.height) || origin.height || 1);
      const range = document.createRange();
      if (typeof range.getBoundingClientRect !== 'function') return;
      const lines: VectorLine[] = [];
      let offset = 0,
        previousTop = Number.NaN;
      for (const character of label) {
        range.setStart(source, offset);
        offset += character.length;
        range.setEnd(source, offset);
        const rect = range.getBoundingClientRect();
        if (!rect.height) continue;
        const previous = lines.at(-1);
        if (previous && Math.abs(rect.top - previousTop) < 1) {
          previous.text += character;
          previous.x = Math.min(previous.x, (rect.left - origin.left) / scaleX);
        } else {
          lines.push({
            text: character,
            x: (rect.left - origin.left) / scaleX,
            y: (rect.top - origin.top + rect.height / 2) / scaleY,
          });
          previousTop = rect.top;
        }
      }
      setLayout((previous) =>
        previous.label === label && JSON.stringify(previous.lines) === JSON.stringify(lines)
          ? previous
          : { label, lines },
      );
    };
    measure();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    resize?.observe(node);
    const unobserve = observeVectorLayout(measure);
    return () => {
      disposed = true;
      resize?.disconnect();
      unobserve();
    };
  }, [label, wrap]);
  return { metrics, lines: layout.label === label ? layout.lines : [] };
}
