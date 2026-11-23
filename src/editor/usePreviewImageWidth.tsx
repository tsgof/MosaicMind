import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { staticImagePresentation, type ImagePresentation } from '../domain/markdownImagePresentation';
import './previewImageWidth.css';

export type BeginImageResize = () => ((width: number) => void) | null;
export type ResolveImageResize = (offset: number) => ReturnType<BeginImageResize>;
export type ResolveVersionedImageResize = (offset: number, version: number) => ReturnType<BeginImageResize>;

type Drag = {
  handle: HTMLSpanElement; id: number; startX: number; width: number; max: number; scale: number;
  apply(width: number): void; listeners: AbortController;
};

function columnWidth(host: HTMLElement) {
  for (let parent = host.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.display === 'inline' || style.display === 'contents') continue;
    return Math.max(1, Math.min(4096, Math.floor(parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))));
  }
  return 4096;
}

export function usePreviewImageWidth(host: RefObject<HTMLSpanElement | null>, align: ImagePresentation['align'], begin: BeginImageResize | undefined) {
  const right = staticImagePresentation({ width: null, align }).align === 'right';
  const drag = useRef<Drag | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const release = () => {
    const current = drag.current;
    if (!current) return null;
    drag.current = null;
    current.listeners.abort();
    if (current.handle.hasPointerCapture(current.id)) current.handle.releasePointerCapture(current.id);
    return current;
  };
  useLayoutEffect(() => {
    setPending(null);
    return () => { release(); };
  }, [begin, align]);

  const cancel = () => { release(); setPending(null); };
  const valueAt = (current: Drag, x: number) => {
    const delta = x - current.startX;
    if (Math.abs(delta) < 4) return null;
    const value = Math.max(1, Math.min(current.max, Math.round(current.width + delta * current.scale)));
    return value === Math.round(current.width) ? null : value;
  };
  const start = (event: PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0 || drag.current || !host.current) return;
    const image = host.current.querySelector('img');
    const width = image?.getBoundingClientRect().width ?? 0;
    if (!image?.naturalWidth || width <= 0) return;
    const apply = begin?.();
    if (!apply) return;
    const handle = event.currentTarget, id = event.pointerId;
    handle.setPointerCapture(id);
    const listeners = new AbortController();
    const cap = Number(getComputedStyle(host.current).getPropertyValue('--image-float-width-cap')) || 1;
    drag.current = { handle, id, startX: event.clientX, width, max: Math.max(1, Math.floor(columnWidth(host.current) * cap)), scale: right ? -1 : align === 'center' ? 2 : 1, apply, listeners };
    const options = { capture: true, signal: listeners.signal };
    window.addEventListener('blur', cancel, options);
    window.addEventListener('resize', cancel, options);
    window.addEventListener('compositionstart', cancel, options);
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }, options);
  };

  return {
    width: begin && pending !== null ? `${pending}px` : undefined,
    // Pointer shortcut only; the adjacent “调整图片” button exposes the same
    // setting (plus units/alignment) to keyboard, touch and assistive tech.
    handle: begin && (
      <span aria-hidden="true" title="拖动调整显示宽度；Esc 取消"
        className="preview-image-width-handle" data-edge={right ? 'left' : 'right'}
        onPointerDown={start}
        onClick={event => { event.preventDefault(); event.stopPropagation(); }}
        onPointerMove={event => {
          const current = drag.current;
          if (current?.id === event.pointerId) setPending(valueAt(current, event.clientX));
        }}
        onPointerUp={event => {
          if (drag.current?.id !== event.pointerId) return;
          const current = release()!;
          setPending(null);
          const width = valueAt(current, event.clientX);
          if (width !== null) current.apply(width);
        }}
        onPointerCancel={event => { if (drag.current?.id === event.pointerId) cancel(); }}
        onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) cancel(); }}>
        <MoveHorizontal size={15} />
        {pending !== null && <span className="preview-image-width-value">{pending} px</span>}
      </span>
    ),
  };
}
