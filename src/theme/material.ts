import type { MarkdownAppearance } from '../editor/markdownSettings';
import type { Thumbnail } from '../editor/glass/imageSamples';
import type { RGB } from '../editor/glass/color';
import { grainThumbnail } from '../editor/glass/grain';
import { imagePlacement } from '../editor/glass/imageSamples';
import { adjustableGrainKernelSchema, usesGlassPane } from '../editor/markdownReadingEnhancement';

/** Composite complete existing materials on opaque strips; never paint the UI. */
export function materialSampler(host: HTMLElement, image: Thumbnail | null, appearance: MarkdownAppearance) {
  const bounds = host.getBoundingClientRect(), scale = Math.min(1, 512 / Math.max(bounds.width, bounds.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bounds.width * scale)); canvas.height = Math.max(1, Math.round(bounds.height * scale));
  const paint = canvas.getContext('2d', { willReadFrequently: true }); if (!paint) throw Error('材质采样不可用');
  const backdrop = appearance.backdrop, style = getComputedStyle(host);
  const grain = host.querySelector<HTMLElement>('.markdown-adaptive-glass')?.dataset.kernel;
  const kernel = adjustableGrainKernelSchema.safeParse(Number(grain));
  if (image && appearance.readingEnhancement.mode === 'grain' && kernel.success) {
    image = grainThumbnail(image, kernel.data, backdrop.fit === 'tile');
  }
  paint.fillStyle = style.getPropertyValue('--bg'); paint.fillRect(0, 0, canvas.width, canvas.height);
  if (backdrop.kind === 'color') { paint.fillStyle = backdrop.color; paint.fillRect(0, 0, canvas.width, canvas.height); }
  if (image && backdrop.kind === 'image') {
    const source = document.createElement('canvas'); source.width = image.width; source.height = image.height;
    source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(image.pixels), image.width, image.height), 0, 0);
    const placement = imagePlacement(bounds, image.aspect, backdrop.fit, backdrop.position);
    const { width, height, x, y } = { width: placement.width * scale, height: placement.height * scale, x: placement.x * scale, y: placement.y * scale };

    if (backdrop.fit === 'tile') {
      for (let cy = y % height - height; cy < canvas.height; cy += height) for (let cx = x % width - width; cx < canvas.width; cx += width) paint.drawImage(source, cx, cy, width, height);
    } else paint.drawImage(source, x, y, width, height);
  }
  if (backdrop.kind !== 'none') {
    const original = document.createElement('canvas'); original.width = canvas.width; original.height = canvas.height;
    original.getContext('2d')!.drawImage(canvas, 0, 0);
    paint.filter = `saturate(${backdrop.saturation}%) brightness(${backdrop.brightness}%)`;
    paint.drawImage(original, 0, 0); paint.filter = 'none';
  }
  const strip = document.createElement('canvas'); strip.width = 192; strip.height = 1;
  const candidate = strip.getContext('2d', { willReadFrequently: true }); if (!candidate) throw Error('材质合成不可用');
  const context = candidate;
  const cache = new Map<string, { key: string; pixels: RGB[] }>(), limitations = new Set<string>();
  function material(el: HTMLElement) {
    const layers: string[] = []; let node: HTMLElement | null = el, opaque = false;
    while (node && node !== host) {
      const computed = getComputedStyle(node);
      if (computed.mixBlendMode !== 'normal' || computed.filter !== 'none' || Number(computed.opacity) !== 1) {
        limitations.add('组透明度、混合或前景滤镜保留原色'); return null;
      }
      const knownPlate = appearance.readingEnhancement.mode === 'plate' && node.matches('.markdown-source,.markdown-preview-pane');
      if (computed.backgroundImage !== 'none' && !knownPlate && !node.matches('.cm-live-rule')) { limitations.add('渐变与嵌套背景图片保留原色'); return null; }
      layers.push(computed.backgroundColor);
      if (knownPlate) layers.push(computed.getPropertyValue('--plate-paint'));
      // Canvas parses native CSS colors, including color(srgb … / alpha).
      context.clearRect(0, 0, 1, 1); context.fillStyle = computed.backgroundColor; context.fillRect(0, 0, 1, 1);
      if (context.getImageData(0, 0, 1, 1).data[3] === 255) { opaque = true; break; }
      node = node.parentElement;
    }
    const pane = el.closest('.markdown-source,.markdown-preview-pane');
    const glass = usesGlassPane(appearance.readingEnhancement.mode) ? host.querySelector<HTMLElement>(pane?.matches('.markdown-source') ? '[data-region="source"]' : '[data-region="preview"]') : null;
    let glassColor = '', blur = 0;
    if (!opaque && glass && !glass.hidden) {
      const g = getComputedStyle(glass); glassColor = g.backgroundColor; blur = Number(/blur\(([\d.]+)px\)/.exec(g.backdropFilter)?.[1] ?? 0);
    }
    if (!opaque && ['halo', 'blur'].includes(appearance.readingEnhancement.mode)) { limitations.add('字形柔光与局部模糊材质保留原前景'); return null; }
    const rect = pane?.getBoundingClientRect() ?? bounds;
    const key = JSON.stringify([opaque ? 'opaque' : [rect.x, rect.y, rect.width, rect.height, glassColor, blur], layers]);
    const old = cache.get(key); if (old) return old;
    const background = document.createElement('canvas'); background.width = canvas.width; background.height = canvas.height;
    const ctx = background.getContext('2d')!;
    ctx.fillStyle = style.getPropertyValue('--bg'); ctx.fillRect(0, 0, background.width, background.height);
    ctx.filter = blur ? `blur(${blur * scale}px)` : 'none'; ctx.drawImage(canvas, 0, 0); ctx.filter = 'none';
    if (glassColor) { ctx.fillStyle = glassColor; ctx.fillRect(0, 0, background.width, background.height); }
    const data = context.createImageData(strip.width, 1);
    for (let i = 0; i < strip.width; i++) {
      const col = i % 16, row = Math.floor(i / 16);
      const x = Math.max(0, Math.min(canvas.width - 1, Math.floor((rect.left - bounds.left + rect.width * (col + .5) / 16) * scale)));
      const y = Math.max(0, Math.min(canvas.height - 1, Math.floor((rect.top - bounds.top + rect.height * (row + .5) / 12) * scale)));
      const pixel = opaque ? [0, 0, 0, 255] : ctx.getImageData(x, y, 1, 1).data;
      data.data.set(pixel, i * 4);
    }
    context.putImageData(data, 0, 0);
    for (const layer of layers.reverse()) { context.fillStyle = layer; context.fillRect(0, 0, strip.width, 1); }
    const bytes = context.getImageData(0, 0, strip.width, 1).data;
    const pixels: RGB[] = Array.from({ length: strip.width }, (_, i) => [bytes[i * 4]!, bytes[i * 4 + 1]!, bytes[i * 4 + 2]!]);
    const result = { key, pixels }; cache.set(key, result); return result;
  }
  return { material, limitations };
}
