import { useEffect, useRef, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';
import { NativeBlurGeometry, visibleTextBoxes, type BlurBox } from './localBlurGeometry';
import './readingEnhancement.css';

export function LocalBackgroundBlur({ enabled, strength, spread, view }: {
  enabled: boolean; strength: number; spread: number; view: RefObject<EditorView | null>;
}) {
  const layer = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = layer.current, host = node?.parentElement;
    if (!enabled || strength === 0 || !node || !host) return;
    const canvas = document.createElement('canvas'), geometry = new NativeBlurGeometry();
    let timer = 0, frame = 0, disposed = false;
    const targets = [...host.querySelectorAll<HTMLElement>('.markdown-source,.markdown-preview-pane')];
    const paint = () => {
      timer = 0;
      frame = requestAnimationFrame(() => {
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
        canvas.width = Math.ceil(bounds.width); canvas.height = Math.ceil(bounds.height);
        const context = canvas.getContext('2d'); if (!context) return;
        const feather = Math.max(2, Math.min(12, spread / 2 + 2));
        context.filter = `blur(${feather}px)`;
        context.fillStyle = '#fff';
        for (const b of boxes) {
          context.beginPath();
          context.roundRect(b.x - bounds.left - spread, b.y - bounds.top - spread,
            b.width + 2 * spread, b.height + 2 * spread, Math.max(3, spread)); context.fill();
        }
        node.style.maskImage = `url("${canvas.toDataURL()}")`;
      });
    };
    const schedule = () => { if (!timer && !frame) timer = window.setTimeout(paint, 60); };
    const editorUpdate = (event: Event) => { geometry.update((event as CustomEvent<ViewUpdate>).detail); schedule(); };
    const mutation = new MutationObserver(schedule), resize = new ResizeObserver(schedule);
    for (const target of targets) { mutation.observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] }); resize.observe(target); }
    host.addEventListener('scroll', schedule, true); host.addEventListener('input', schedule, true);
    host.addEventListener('load', schedule, true); resize.observe(host);
    host.addEventListener('markdown-reading-layout', editorUpdate);
    document.fonts?.addEventListener('loadingdone', schedule);
    schedule();
    return () => {
      disposed = true; clearTimeout(timer); cancelAnimationFrame(frame); mutation.disconnect(); resize.disconnect();
      host.removeEventListener('scroll', schedule, true); host.removeEventListener('input', schedule, true);
      host.removeEventListener('load', schedule, true); document.fonts?.removeEventListener('loadingdone', schedule);
      host.removeEventListener('markdown-reading-layout', editorUpdate);
      node.style.maskImage = ''; geometry.dispose(); canvas.width = canvas.height = 0;
    };
  }, [enabled, strength, spread, view]);
  return enabled && strength > 0 ? <span ref={layer} className="markdown-local-background-blur" aria-hidden="true"
    style={{ filter: `blur(${strength}px) saturate(var(--backdrop-saturation)) brightness(var(--backdrop-brightness))` }} /> : null;
}
