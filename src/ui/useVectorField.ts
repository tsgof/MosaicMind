import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { observeVectorLayout } from './vectorLayoutObservers';
import { fieldDisplayText, measureField, readFieldStyle, type FieldComposition, type FieldPaint, type FieldStyle, type NativeField } from './vectorFieldGeometry';
import { measureTextarea } from './vectorTextareaGeometry';

type Snapshot = { style: FieldStyle; paint: FieldPaint };

export function useVectorField<T extends NativeField = HTMLInputElement>(className: string | undefined, inlineStyle: unknown, appearance: string) {
  const input = useRef<T>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  const style = useRef<FieldStyle | null>(null);
  const composing = useRef<FieldComposition | null>(null);
  const measured = useRef<{ key: string; style: FieldStyle } | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const read = useCallback(() => {
    const node = input.current;
    if (!node || !mirror.current || !style.current) return;
    const key = JSON.stringify([fieldDisplayText(node), node.placeholder, node.selectionStart, node.selectionEnd, node.scrollLeft, node.scrollTop, node.clientWidth, node.clientHeight, node.validity.badInput, document.activeElement === node, composing.current]);
    if (measured.current?.key === key && measured.current.style === style.current) return;
    measured.current = { key, style: style.current };
    const paint = node instanceof HTMLTextAreaElement ? measureTextarea(node, mirror.current, style.current, composing.current) : measureField(node, mirror.current, style.current, composing.current);
    const next = { style: style.current, paint };
    setSnapshot(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
  }, []);
  const readStyle = useCallback(() => {
    if (input.current) { style.current = readFieldStyle(input.current); read(); }
  }, [read]);
  useLayoutEffect(readStyle, [readStyle, className, inlineStyle, appearance]);
  // Controlled prop updates/rejections are read only after React has restored the native value.
  useLayoutEffect(read);
  useLayoutEffect(() => {
    const node = input.current;
    if (!node) return;
    let disposed = false;
    let frame = 0;
    let compositionFrame = 0;
    let styleFrame = 0;
    // Microtasks can run between native target and React's delegated handlers.
    // A frame reads after the complete event/default action and never restores a stale value.
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (!disposed) read(); });
    };
    const start = () => {
      cancelAnimationFrame(compositionFrame);
      composing.current = { from: node.selectionStart ?? 0, length: 0 };
      node.parentElement?.setAttribute('data-composing', 'true');
      later();
    };
    const end = () => {
      cancelAnimationFrame(compositionFrame);
      compositionFrame = requestAnimationFrame(() => {
        composing.current = null;
        node.parentElement?.removeAttribute('data-composing');
        read();
      });
    };
    const updateComposition = (event: Event) => {
      if (composing.current) composing.current.length = (event as CompositionEvent).data.length;
      later();
    };
    const refresh = () => {
      cancelAnimationFrame(styleFrame);
      styleFrame = requestAnimationFrame(readStyle);
    };
    const events = ['input', 'change', 'select', 'selectionchange', 'scroll', 'focus', 'blur', 'keyup', 'pointerup'] as const;
    events.forEach(event => node.addEventListener(event, later));
    node.addEventListener('compositionstart', start);
    node.addEventListener('compositionupdate', updateComposition);
    node.addEventListener('compositionend', end);
    node.form?.addEventListener('reset', later);
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(readStyle);
    resize?.observe(node);
    const context = node.closest('.markdown-document');
    const attributes = context ? new MutationObserver(readStyle) : null;
    if (context) attributes?.observe(context, { attributes: true });
    node.addEventListener('focus', refresh);
    node.addEventListener('blur', refresh);
    const unobserve = observeVectorLayout(readStyle);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(compositionFrame);
      cancelAnimationFrame(styleFrame);
      events.forEach(event => node.removeEventListener(event, later));
      node.removeEventListener('compositionstart', start);
      node.removeEventListener('compositionupdate', updateComposition);
      node.removeEventListener('compositionend', end);
      node.form?.removeEventListener('reset', later);
      node.removeEventListener('focus', refresh);
      node.removeEventListener('blur', refresh);
      attributes?.disconnect();
      resize?.disconnect(); unobserve();
    };
  }, [read, readStyle]);
  return { input, mirror, snapshot };
}
