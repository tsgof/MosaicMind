import { useLayoutEffect, useRef } from 'react';
import type { DisplayMode } from './markdownDisplayModeOptions';
import type { MarkdownAppearance } from '../markdownSettings';
import { glassMaterial, rgb } from '../glass/color';
import { acquireThumbnail, imagePlacement, sampleRegion, type Box, type Thumbnail } from '../glass/imageSamples';
import { grainThumbnail, grainUrl } from '../glass/grain';
import { usesGlassPane } from '../markdownReadingEnhancement';
import './adaptiveGlass.css';

/** A viewport-bounded sibling behind the foreground. No editor/content reads,
 * no scroll loop, no text-shaped mask, and no settings writes. */
export function AdaptiveGlass({ appearance, displayMode }: { appearance: MarkdownAppearance; displayMode: DisplayMode }) {
  const root = useRef<HTMLSpanElement>(null);
  const clarity = useRef(appearance.glassClarity), refresh = useRef(() => {}), drawBeforePaint = useRef(() => {});
  useLayoutEffect(() => { clarity.current = appearance.glassClarity; refresh.current(); }, [appearance.glassClarity]);
  const kernel = useRef(appearance.grainKernel);
  useLayoutEffect(() => { kernel.current = appearance.grainKernel; refresh.current(); }, [appearance.grainKernel]);
  const { backdrop, width, inputMode, textColor, readingEnhancement: { mode } } = appearance;
  useLayoutEffect(() => {
    const layer = root.current, host = layer?.parentElement;
    if (!usesGlassPane(mode) || !layer || !host) return;
    const lease = backdrop.kind === 'image' && backdrop.image ? acquireThumbnail(backdrop.image) : null;
    let disposed = false, frame = 0, thumbnail: Thumbnail | null = lease?.thumbnail ?? null;
    let status = thumbnail ? 'adaptive' : lease ? 'loading' : 'no_image';
    const forced = matchMedia('(forced-colors: active)');
    const regions = [...layer.children] as HTMLElement[];
    const draw = () => {
      frame = 0; if (disposed) return;
      const grain = !forced.matches && mode === 'grain' && thumbnail ? grainThumbnail(thumbnail, kernel.current, backdrop.fit === 'tile') : null;
      const texture = grain ? grainUrl(grain) : null;
      layer.dataset.status = forced.matches ? 'forced_colors' : grain && !texture ? 'fallback' : status;
      layer.dataset.kernel = texture ? String(kernel.current) : '';
      const bounds = host.getBoundingClientRect();
      if (!bounds.width || !bounds.height || forced.matches) return;
      const hostBox: Box = { x: 0, y: 0, width: bounds.width, height: bounds.height };
      const theme = rgb(getComputedStyle(host).getPropertyValue('--bg'), [245, 247, 246]);
      const targets = [...host.querySelectorAll<HTMLElement>('.markdown-source,.markdown-preview-pane')];
      targets.forEach((target, i) => {
        const region = regions[i]!;
        const clip = target.getBoundingClientRect();
        if (!clip.width || !clip.height) { region.hidden = true; return; }
        let content = target.querySelector<HTMLElement>('.cm-content,.markdown-preview-body') ?? target;
        if (!content.getBoundingClientRect().width) content = target.querySelector<HTMLElement>('.markdown-native-input') ?? target;
        // Material belongs to the viewport, including its native scroll track.
        // Reading width only constrains text; it must not detach the scrollbar.
        const left = clip.left + parseFloat(getComputedStyle(target).paddingLeft), right = clip.right;
        const box = { x: left - bounds.left, y: clip.top - bounds.top, width: right - left, height: clip.height };
        const foreground = rgb(getComputedStyle(content).color, [29, 41, 39]);
        const samples = mode === 'grain' ? texture && grain : thumbnail;
        const material = glassMaterial(samples ? sampleRegion(samples, hostBox, box, backdrop, theme) : [], foreground, theme, clarity.current);
        region.hidden = false;
        Object.assign(region.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`,
          backgroundColor: `rgba(${material.tint.map(Math.round).join(',')},${material.opacity})`, backdropFilter: `blur(${material.blur}px)` });
        const blur = mode === 'glass' ? material.blur : 0;
        if (mode === 'grain') region.style.backdropFilter = 'none';
        const bitmap = region.firstElementChild as HTMLElement | null;
        if (bitmap) {
          bitmap.hidden = !texture;
          if (texture && grain) {
            const image = imagePlacement(hostBox, grain.aspect, backdrop.fit, backdrop.position);
            Object.assign(bitmap.style, { backgroundImage: 'url("' + texture + '")',
              backgroundSize: image.width + 'px ' + image.height + 'px',
              backgroundPosition: (image.x - box.x) + 'px ' + (image.y - box.y) + 'px' });
          }
        }
        region.dataset.target = String(material.target); region.dataset.opacity = String(material.opacity); region.dataset.blur = String(blur);
      });
    };
    const schedule = () => { if (!disposed && !frame) frame = requestAnimationFrame(draw); };
    refresh.current = schedule;
    drawBeforePaint.current = () => {
      cancelAnimationFrame(frame);
      draw();
    };
    const contentWidths = new WeakMap<Element, number>();
    const resize = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target.matches('.cm-content,.markdown-preview-body,.markdown-native-input')) {
          const previous = contentWidths.get(entry.target); contentWidths.set(entry.target, entry.contentRect.width);
          if (previous === entry.contentRect.width) continue;
        }
        schedule();
      }
    }), mutation = new MutationObserver(schedule);
    resize.observe(host);
    for (const node of host.querySelectorAll('.markdown-panes,.markdown-source,.markdown-preview-pane')) resize.observe(node);
    for (const node of host.querySelectorAll('.cm-content,.markdown-preview-body,.markdown-native-input')) resize.observe(node);
    mutation.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    mutation.observe(host, { attributes: true, attributeFilter: ['style', 'data-tone', 'data-text-color'] });
    document.fonts?.addEventListener('loadingdone', schedule); forced.addEventListener('change', schedule);
    if (!thumbnail) void lease?.promise.then(image => { if (!disposed) { thumbnail = image; status = 'adaptive'; schedule(); } }, () => {
      if (!disposed) { thumbnail = null; status = 'fallback'; schedule(); }
    });
    return () => { disposed = true; refresh.current = () => {}; drawBeforePaint.current = () => {}; cancelAnimationFrame(frame); resize.disconnect(); mutation.disconnect(); lease?.release(); thumbnail = null;
      document.fonts?.removeEventListener('loadingdone', schedule); forced.removeEventListener('change', schedule); };
  }, [mode, backdrop, width, inputMode, textColor]);
  // Mode geometry is committed by React. Update the existing material before
  // that layout can paint, without renewing its image lease or changing opacity.
  useLayoutEffect(() => { drawBeforePaint.current(); }, [displayMode, mode, backdrop, width, inputMode, textColor]);
  return usesGlassPane(mode) ? <span ref={root} className="markdown-adaptive-glass" aria-hidden="true">
    <span data-region="source">{mode === 'grain' && <span className="markdown-grain-bitmap" hidden />}</span>
    <span data-region="preview">{mode === 'grain' && <span className="markdown-grain-bitmap" hidden />}</span>
  </span> : null;
}
