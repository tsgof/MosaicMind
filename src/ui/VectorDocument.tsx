import { createElement, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type Ref } from 'react';
import { documentViewport, visibleDocumentLines } from './documentVectorGeometry';
import { observeVectorLayout } from './vectorLayoutObservers';
import { documentVectorBlocks } from './documentVectorBlocks';
import { createDocumentPaint, paintDocumentLines } from './documentVectorPaint';
import './vectorDocument.css';

type DocumentTag = 'pre' | 'article' | 'blockquote' | 'div';

/** SVG projection of native layout. Read-only strings may use layout blocks;
 * editable DOM stays intact. This never handles keys or writes source text. */
export function VectorDocument<T extends DocumentTag = 'pre'>({ as, children, ref: forwarded, editing = false, ...props }: { as?: T; ref?: Ref<HTMLElement>; editing?: boolean } & ComponentPropsWithoutRef<T>) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (typeof forwarded === 'function') {
      const cleanup = forwarded(ref.current);
      return () => { if (typeof cleanup === 'function') cleanup(); else forwarded(null); };
    }
    if (forwarded) { forwarded.current = ref.current; return () => { forwarded.current = null; }; }
  }, [forwarded]);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || typeof Range.prototype.getBoundingClientRect !== 'function') return;
    const layer = createDocumentPaint();
    root.append(layer);
    let frame = 0, disposed = false, composing = false;
    const paint = () => {
      if (disposed || composing) return;
      if (layer.parentElement !== root) root.append(layer);
      const viewport = documentViewport(root), bounds = root.getBoundingClientRect();
      const lines = visibleDocumentLines(root, viewport);
      layer.style.left = `${(viewport.left - bounds.left) / viewport.scale + root.scrollLeft - root.clientLeft}px`;
      layer.style.top = `${(viewport.top - bounds.top) / viewport.scale + root.scrollTop - root.clientTop}px`;
      layer.setAttribute('width', String(Math.max(0, viewport.right - viewport.left) / viewport.scale));
      layer.setAttribute('height', String(Math.max(0, viewport.bottom - viewport.top) / viewport.scale));
      paintDocumentLines(layer, lines);
      if (root.dataset.vectorDocument !== 'true') root.dataset.vectorDocument = 'true';
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(paint); };
    const startComposition = () => {
      composing = true; root.dataset.vectorComposing = 'true'; layer.style.visibility = 'hidden';
    };
    const endComposition = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        composing = false; root.removeAttribute('data-vector-composing'); layer.style.visibility = ''; paint();
      });
    };
    if (editing) { root.addEventListener('compositionstart', startComposition, true); root.addEventListener('compositionend', endComposition, true); }
    const observer = new MutationObserver(records => { if (records.some(record => !layer.contains(record.target) && record.target !== layer && !(record.type === 'attributes' && record.target === root && record.attributeName === 'data-vector-document'))) schedule(); });
    observer.observe(root, { childList: true, characterData: true, subtree: true, attributes: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule); resize?.observe(root);
    document.addEventListener('scroll', schedule, true); window.addEventListener('resize', schedule);
    const unobserve = observeVectorLayout(schedule);
    paint();
    return () => {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); resize?.disconnect(); unobserve();
      document.removeEventListener('scroll', schedule, true); window.removeEventListener('resize', schedule);
      root.removeEventListener('compositionstart', startComposition, true); root.removeEventListener('compositionend', endComposition, true);
      root.removeAttribute('data-vector-document'); root.removeAttribute('data-vector-composing'); layer.remove();
    };
  }, [editing]);
  return createElement(as ?? 'pre', { ...props, ref }, editing ? children : documentVectorBlocks(children));
}
