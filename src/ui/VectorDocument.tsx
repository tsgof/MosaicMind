import { createElement, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type Ref } from 'react';
import { documentViewport, visibleDocumentLines } from './documentVectorGeometry';
import { observeVectorLayout } from './vectorLayoutObservers';
import { documentVectorBlocks } from './documentVectorBlocks';
import './vectorDocument.css';

const namespace = 'http://www.w3.org/2000/svg';
type DocumentTag = 'pre' | 'article' | 'blockquote' | 'div';

/** Read-only long copy. Original text remains selectable and accessible. This
 * does not handle or replace any editing session and never writes source text. */
export function VectorDocument<T extends DocumentTag = 'pre'>({ as, children, ref: forwarded, ...props }: { as?: T; ref?: Ref<HTMLElement> } & ComponentPropsWithoutRef<T>) {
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
    const layer = document.createElementNS(namespace, 'svg');
    layer.classList.add('vector-document-paint');
    layer.setAttribute('aria-hidden', 'true'); layer.setAttribute('focusable', 'false');
    root.append(layer);
    let frame = 0, disposed = false;
    const paint = () => {
      if (disposed) return;
      if (layer.parentElement !== root) root.append(layer);
      const viewport = documentViewport(root), bounds = root.getBoundingClientRect();
      const lines = visibleDocumentLines(root, viewport);
      const nodes = lines.map(line => {
        const text = document.createElementNS(namespace, 'text');
        text.textContent = line.text;
        text.setAttribute('x', String(line.x)); text.setAttribute('y', String(line.y));
        text.setAttribute('dominant-baseline', 'central'); text.setAttribute('fill', line.color);
        text.setAttribute('direction', line.direction);
        text.style.font = line.font; text.style.letterSpacing = line.spacing;
        return text;
      });
      layer.style.left = `${(viewport.left - bounds.left) / viewport.scale + root.scrollLeft - root.clientLeft}px`;
      layer.style.top = `${(viewport.top - bounds.top) / viewport.scale + root.scrollTop - root.clientTop}px`;
      layer.setAttribute('width', String(Math.max(0, viewport.right - viewport.left) / viewport.scale));
      layer.setAttribute('height', String(Math.max(0, viewport.bottom - viewport.top) / viewport.scale));
      layer.replaceChildren(...nodes);
      root.dataset.vectorDocument = 'true';
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(paint); };
    const observer = new MutationObserver(records => { if (records.some(record => !layer.contains(record.target) && record.target !== layer && !(record.type === 'attributes' && record.target === root && record.attributeName === 'data-vector-document'))) schedule(); });
    observer.observe(root, { childList: true, characterData: true, subtree: true, attributes: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule); resize?.observe(root);
    document.addEventListener('scroll', schedule, true); window.addEventListener('resize', schedule);
    const unobserve = observeVectorLayout(schedule);
    paint();
    return () => {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); resize?.disconnect(); unobserve();
      document.removeEventListener('scroll', schedule, true); window.removeEventListener('resize', schedule);
      root.removeAttribute('data-vector-document'); layer.remove();
    };
  }, []);
  return createElement(as ?? 'pre', { ...props, ref }, documentVectorBlocks(children));
}
