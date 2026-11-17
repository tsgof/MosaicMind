import type { MarkdownAppearance } from '../editor/markdownSettings';
import type { Thumbnail } from '../editor/glass/imageSamples';
import { rgb, contrast } from '../editor/glass/color';
import { foregroundTargets, solveForeground, type ForegroundRole } from './palette';
import { coverageLimitations, foregroundBoundary, foregroundRole, hasManualColor } from './roles';
import { materialSampler } from './material';
import type { ForegroundDiagnostic, ThemeResult } from './runtime';
import './foreground.css';

export function paintForeground(host: HTMLElement, image: Thumbnail | null, appearance: MarkdownAppearance, result: ThemeResult) {
  const targets = foregroundTargets(result.tokens, result.mode), materials = materialSampler(host, image, appearance);
  const undos: (() => void)[] = [], diagnostics: ForegroundDiagnostic[] = [], cache = new Map<string, ReturnType<typeof solveForeground>>();
  const bounds = host.getBoundingClientRect();
  const visible = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > bounds.top && r.top < bounds.bottom && r.right > bounds.left && r.left < bounds.right; };
  const write = (el: HTMLElement, property: string, value: string) => {
    const old = el.style.getPropertyValue(property), priority = el.style.getPropertyPriority(property);
    el.style.setProperty(property, value);
    undos.push(() => { if (el.style.getPropertyValue(property) === value) { if (old) el.style.setProperty(property, old, priority); else el.style.removeProperty(property); } });
  };
  const attribute = (el: HTMLElement, name: string, value = '') => {
    const old = el.getAttribute(name); el.setAttribute(name, value);
    undos.push(() => { if (el.getAttribute(name) === value) { if (old === null) el.removeAttribute(name); else el.setAttribute(name, old); } });
  };
  const bind = (el: HTMLElement, role: ForegroundRole, kind: 'text' | 'mark', property: string, attr: string, attrValue = '') => {
    if (!visible(el) || hasManualColor(el, host) || kind === 'text' && appearance.textColor) return;
    const material = materials.material(el); if (!material) return;
    const cssColor = getComputedStyle(el).color;
    const alpha = cssColor.startsWith('rgba(') ? Number(cssColor.split(',')[3]?.replace(')', '')) : 1;
    const opacity = Math.max(0, Math.min(1, alpha));
    const key = [role, material.key, opacity, kind].join('|');
    let value = cache.get(key);
    if (!value) {
      value = solveForeground(targets[role], role, material.pixels, opacity, kind); cache.set(key, value);
      if (diagnostics.length < 128) diagnostics.push({ role, material: 'm' + diagnostics.length, opacity, ...value });
    }
    const channels = rgb(value.color, [0, 0, 0]);
    write(el, property, opacity === 1 ? value.color : `rgba(${channels.join(',')},${opacity})`); attribute(el, attr, attrValue);
  };
  try {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT), leaves = new Set<HTMLElement>();
    let count = 0;
    while (walker.nextNode()) {
      if (++count > 12000) { materials.limitations.add('当前前景扫描达到12000节点预算，后续节点保留原色'); break; }
      const el = walker.currentNode.parentElement;
      if (el && walker.currentNode.textContent?.trim() && !el.closest(foregroundBoundary)) leaves.add(el);
    }
    for (const el of host.querySelectorAll<HTMLElement>('.markdown-native-input')) leaves.add(el);
    for (const el of leaves) bind(el, foregroundRole(el), 'text', '--theme-foreground', 'data-theme-foreground');
    for (const el of host.querySelectorAll<HTMLElement>('li:not(.task-list-item)')) bind(el, 'marker', 'mark', '--theme-marker', 'data-theme-marker');
    for (const el of host.querySelectorAll<HTMLElement>('blockquote,.cm-live-quote,.markdown-alert')) bind(el, el.matches('.markdown-alert') ? foregroundRole(el) : 'marker', 'mark', '--theme-border', 'data-theme-border', 'left');
    for (const el of host.querySelectorAll<HTMLElement>('hr,.footnotes,.cm-live-rule')) bind(el, 'rule', 'mark', '--theme-border', 'data-theme-border', 'top');
    for (const el of host.querySelectorAll<HTMLElement>('td,th,.cm-live-table-cell')) bind(el, 'rule', 'mark', '--theme-border', 'data-theme-border', 'all');
    // VectorToggle paints its visible checkbox with SVG, not the hidden input.
    for (const el of host.querySelectorAll<HTMLElement>('.vector-toggle')) {
      if (!visible(el)) continue;
      const material = materials.material(el); if (!material) continue;
      const opacity = Number(getComputedStyle(el.querySelector('svg') ?? el).opacity);
      const value = solveForeground(targets.marker, 'marker', material.pixels, opacity, 'mark');
      for (const key of ['--accent', '--border', '--border-strong']) write(el, key, value.color);
      write(el, '--accent-text', contrast(rgb(value.color, [0, 0, 0]), [255, 255, 255]) >= contrast(rgb(value.color, [0, 0, 0]), [0, 0, 0]) ? '#ffffff' : '#000000');
      if (diagnostics.length < 128) diagnostics.push({ role: 'marker', material: 'checkbox', opacity, ...value });
    }
    return { diagnostics, limitations: [...coverageLimitations, ...materials.limitations], restore: () => undos.reverse().forEach(undo => undo()) };
  } catch (error) { undos.reverse().forEach(undo => undo()); throw error; }
}
