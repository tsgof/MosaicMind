import { useLayoutEffect, useId, useRef, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';
import { NativeBlurGeometry, visibleTextBoxes, type BlurBox } from './localBlurGeometry';
import './readingEnhancement.css';

export function LocalBackgroundBlur({ enabled, strength, spread, view, paintLayout }: {
  enabled: boolean; strength: number; spread: number; view: RefObject<EditorView | null>;
  paintLayout: RefObject<(() => void) | null>;
}) {
  const layer = useRef<HTMLSpanElement>(null);
  const path = useRef<SVGPathElement>(null), filter = useRef<SVGFilterElement>(null);
  const maskId = `reading-blur-${useId()}`, filterId = `${maskId}-feather`;
  const active = enabled && strength > 0;
  const feather = Math.max(2, Math.min(12, spread / 2 + 2));
  useLayoutEffect(() => {
    const node = layer.current, host = node?.parentElement;
    if (!active || !node || !host) return;
    const geometry = new NativeBlurGeometry();
    let frame = 0, disposed = false;
    const targets = [...host.querySelectorAll<HTMLElement>('.markdown-source,.markdown-preview-pane')];
    const draw = () => {
      frame = 0; if (disposed) return;
      const bounds = host.getBoundingClientRect(), boxes: BlurBox[] = [];
      if (!bounds.width || !bounds.height) return;
      for (const target of targets) {
        const clip = target.getBoundingClientRect();
        if (!clip.width || !clip.height) continue;
        const content = target.querySelector<HTMLElement>('.cm-content,.markdown-preview-body');
        if (content) boxes.push(...visibleTextBoxes(content, clip));
        const native = target.querySelector<HTMLTextAreaElement>('.markdown-native-input');
        if (native) boxes.push(...geometry.boxes(native, clip, view.current));
      }
      filter.current?.setAttribute('width', String(Math.ceil(bounds.width) + 96));
      filter.current?.setAttribute('height', String(Math.ceil(bounds.height) + 96));
      // Keep one live mask resource: replacing PNG URLs introduces image decode
      // and compositor gaps on every scroll. Only its bounded path changes.
      path.current?.setAttribute('d', boxes.map(b => {
        const x = b.x - bounds.left - spread, y = b.y - bounds.top - spread;
        const w = b.width + 2 * spread, h = b.height + 2 * spread;
        const r = Math.min(Math.max(3, spread), w / 2, h / 2);
        return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
      }).join(''));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
    // A mode/session commit must not paint with the previous pane's mask. Normal
    // scrolling and viewport updates still coalesce to one draw per frame.
    paintLayout.current = () => { cancelAnimationFrame(frame); draw(); };
    const editorUpdate = (event: Event) => { geometry.update((event as CustomEvent<ViewUpdate>).detail); schedule(); };
    const mutation = new MutationObserver(schedule), resize = new ResizeObserver(schedule);
    for (const target of targets) { mutation.observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] }); resize.observe(target); }
    host.addEventListener('scroll', schedule, true); host.addEventListener('input', schedule, true);
    host.addEventListener('load', schedule, true); resize.observe(host);
    host.addEventListener('markdown-reading-layout', editorUpdate);
    document.fonts?.addEventListener('loadingdone', schedule);
    if (view.current) paintLayout.current();
    return () => {
      paintLayout.current = null;
      disposed = true; cancelAnimationFrame(frame); mutation.disconnect(); resize.disconnect();
      host.removeEventListener('scroll', schedule, true); host.removeEventListener('input', schedule, true);
      host.removeEventListener('load', schedule, true); document.fonts?.removeEventListener('loadingdone', schedule);
      host.removeEventListener('markdown-reading-layout', editorUpdate);
      geometry.dispose();
    };
  }, [active, spread, view, paintLayout]);
  return active ? <span ref={layer} className="markdown-local-background-blur" aria-hidden="true"
    style={{ maskImage: `url("#${maskId}")`, filter: `blur(${strength}px) saturate(var(--backdrop-saturation)) brightness(var(--backdrop-brightness))` }}>
    <svg width="100%" height="100%" focusable="false">
      <defs>
        <filter ref={filter} id={filterId} filterUnits="userSpaceOnUse" x="-48" y="-48">
          <feGaussianBlur stdDeviation={feather} />
        </filter>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%" style={{ maskType: 'alpha' }}>
          <path ref={path} fill="white" filter={`url(#${filterId})`} />
        </mask>
      </defs>
    </svg>
  </span> : null;
}
