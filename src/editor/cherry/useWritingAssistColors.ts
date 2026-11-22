import { useLayoutEffect, type RefObject } from 'react';
import { contrast, mix, rgb, type RGB } from '../glass/color';
import type { MarkdownAppearance } from '../markdownSettings';

const dark: RGB = [0, 0, 0], light: RGB = [255, 255, 255];
const css = (color: RGB) => `rgb(${color.map(Math.round).join(', ')})`;
const opposite = (color: RGB) => contrast(color, dark) >= contrast(color, light) ? dark : light;

/** Normal palettes flow through shared CSS tokens. Resolve only local overrides
 * for a solid document background or an explicitly selected manuscript ink. */
export function useWritingAssistColors(layer: RefObject<HTMLDivElement | null>, appearance: MarkdownAppearance) {
  const { backdrop, textColor, imageTheme, readingEnhancement } = appearance;
  const solid = backdrop.kind === 'color' && readingEnhancement.mode !== 'plate' &&
    !(imageTheme.enabled && imageTheme.seed) ? backdrop.color : null;
  useLayoutEffect(() => {
    const node = layer.current;
    if (!node || (!solid && !textColor)) return;
    const root = node.ownerDocument.documentElement;
    const sync = () => {
      const tokens = getComputedStyle(node);
      const background = rgb(solid || tokens.getPropertyValue('--plate-bg').trim() || tokens.getPropertyValue('--bg').trim(), light);
      const foreground = rgb(textColor || tokens.getPropertyValue('--text').trim(), dark);
      let bg = background, ink = foreground;
      if (contrast(bg, ink) < 4.5) {
        if (textColor) bg = opposite(ink);
        else ink = opposite(bg);
      }
      const [r, g, b] = mix(bg, ink, .07);
      const active: RGB = [Math.round(r), Math.round(g), Math.round(b)];
      node.style.setProperty('--assist-resolved-bg', css(bg));
      node.style.setProperty('--assist-resolved-ink', css(ink));
      node.style.setProperty('--assist-resolved-active', css(contrast(active, ink) >= 4.5 ? active : bg));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'style'] });
    return () => {
      observer.disconnect();
      for (const token of ['bg', 'ink', 'active']) node.style.removeProperty(`--assist-resolved-${token}`);
    };
  }, [layer, solid, textColor, backdrop.tone, appearance.readingPlate.tone, readingEnhancement.mode]);
}
