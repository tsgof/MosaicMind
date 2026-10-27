// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyCommand,
  newDocument,
  validateDocument,
  importDocument,
  type TopicStyle,
  type MindmapDocument,
} from './domain';
import { styleResolver, mapEnvironment, browserStyleEnvironment } from './styles';
import { measureTopics } from './measure';
import { parseOutlineText } from './outlineText';
import { renderMapSvg } from './export';
const env = { text: '#20334a', surface: '#ffffff', background: '#f3f6fa', border: '#ccd8e5' };
function tree() {
  let d = newDocument(null);
  d = applyCommand(d, { type: 'add', parentId: d.rootId });
  d = applyCommand(d, { type: 'add', parentId: d.topics[1]!.id });
  d = applyCommand(d, { type: 'add', parentId: d.rootId });
  return d;
}
function format(d: MindmapDocument, index: number, style: Partial<TopicStyle>, scope: 'branch' | 'node' = 'node') {
  return applyCommand(d, { type: 'format', ids: [d.topics[index]!.id], style, scope });
}
afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('style');
});
describe('shared mindmap style cascade', () => {
  it('resolves map defaults, first branch inheritance, explicit overrides and per-field reset', () => {
    let d = tree();
    d = format(d, 1, { width: 260, fontSize: 24, fill: '#123456', bold: true }, 'branch');
    const resolve = (index: number) => styleResolver(d, env).resolve(d.topics[index]!);
    expect(resolve(2)).toMatchObject({ width: 260, fontSize: 24, fill: '#123456', bold: true });
    expect(resolve(3)).toMatchObject({ width: 180, fontSize: 16, fill: env.surface, bold: false });
    d = format(d, 2, { fontSize: 12, fill: '#ffffff' });
    expect(resolve(2)).toMatchObject({ fontSize: 12, width: 260, fill: '#ffffff' });
    d = applyCommand(d, { type: 'format', ids: [d.topics[2]!.id], style: {}, scope: 'node', unset: ['fontSize'] });
    expect(resolve(2)).toMatchObject({ fontSize: 24, fill: '#ffffff' });
    d = applyCommand(d, { type: 'format', ids: [d.topics[2]!.id], style: {}, scope: 'node', replace: true });
    expect(resolve(2)).toMatchObject({ fontSize: 24, fill: '#123456' });
    expect(() => format(d, 2, { bold: true }, 'branch')).toThrow('一级分支');
  });
  it('preserves legacy serialized data and explicit values until the user resets them', () => {
    const legacy = tree();
    delete legacy.theme;
    for (const t of legacy.topics) delete t.styleOverrides;
    legacy.topics[2]!.style = { fontSize: 19, width: 220, color: null, fill: '#eeddcc', border: null, bold: false };
    const source = JSON.stringify(legacy);
    expect(validateDocument(JSON.parse(source))).toEqual(legacy);
    let d = format(legacy, 1, { fontSize: 30, fill: '#112233' }, 'branch');
    expect(styleResolver(d, env).resolve(d.topics[2]!)).toMatchObject({ fontSize: 19, width: 220, fill: '#eeddcc' });
    d = applyCommand(d, { type: 'theme', theme: 'midnight', clearOverrides: false });
    expect(d.topics).toEqual(format(legacy, 1, { fontSize: 30, fill: '#112233' }, 'branch').topics);
    expect(JSON.stringify(legacy)).toBe(source);
    d = applyCommand(d, { type: 'theme', theme: 'paper', clearOverrides: true });
    expect(d.topics.every((t) => Object.keys(t.styleOverrides!).length === 0 && !t.branchStyle)).toBe(true);
    expect(styleResolver(d).resolve(d.topics[2]!)).toMatchObject({ fontSize: 16, fill: '#ffffff' });
  });
  it('captures effective format once and batch applies only node formatting', () => {
    let d = format(tree(), 1, { fill: '#345678', width: 280, shape: 'diamond' }, 'branch');
    d.topics[2]!.note = 'note';
    d.topics[2]!.locked = true;
    const captured = styleResolver(d, env).resolve(d.topics[2]!);
    const before = structuredClone(d);
    d = applyCommand(d, {
      type: 'format',
      ids: [d.rootId, d.topics[2]!.id, d.topics[3]!.id],
      style: captured,
      scope: 'node',
      replace: true,
    });
    d.topics.forEach((t, i) => {
      const rest = { ...t };
      delete rest.styleOverrides;
      const original = { ...before.topics[i]! };
      delete original.styleOverrides;
      expect(rest).toEqual(original);
    });
    expect(d.relationships).toEqual(before.relationships);
    d = format(d, 1, { fill: '#ffffff' }, 'branch');
    expect(styleResolver(d, env).resolve(d.topics[2]!).fill).toBe('#345678');
    expect(captured.fill).toBe('#345678');
  });
  it('carries style intent through portable import and resolves according to the new parent after moving', () => {
    let d = format(tree(), 1, { fontSize: 28 }, 'branch');
    d = format(d, 3, { fontSize: 12 }, 'branch');
    const imported = importDocument({ format: 'mosaicmind-mindmap', formatVersion: 1, document: d }, null);
    expect(styleResolver(imported, env).resolve(imported.topics[2]!).fontSize).toBe(28);
    d = applyCommand(d, { type: 'move', ids: [d.topics[2]!.id], parentId: d.topics[3]!.id, index: 0 });
    expect(styleResolver(d, env).resolve(d.topics[2]!).fontSize).toBe(12);
  });
  it('uses identical inherited dimensions, shape and colours for layout and export in light and dark environments', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (s: string) => ({ width: s.length * 8 }),
    } as CanvasRenderingContext2D);
    for (const theme of ['adaptive', 'paper', 'midnight'] as const) {
      let d = format(tree(), 1, { width: 300, fontSize: 26, shape: 'diamond', fill: '#345678' }, 'branch');
      d = applyCommand(d, { type: 'theme', theme, clearOverrides: false });
      const serialized = JSON.stringify(d);
      for (const environment of [
        env,
        { text: '#ffffff', surface: '#112233', background: '#000000', border: '#334455' },
      ]) {
        const result = renderMapSvg(d, environment);
        const svg = new DOMParser().parseFromString(result.svg, 'image/svg+xml');
        const groups = svg.querySelectorAll('g');
        const measured = measureTopics(d);
        const style = styleResolver(d, environment).resolve(d.topics[2]!);
        expect(measured[2]!.width).toBe(style.width);
        expect(groups[2]!.querySelector('polygon')!.getAttribute('fill')).toBe(style.fill);
        expect(groups[2]!.querySelector('text')!.getAttribute('font-size')).toBe(String(style.fontSize));
        expect(groups[2]!.querySelector('polygon')!.getAttribute('points')).toContain(`${style.width / 2},1`);
        expect(svg.querySelector('rect')!.getAttribute('fill')).toBe(mapEnvironment(d, environment).background);
      }
      expect(JSON.stringify(d)).toBe(serialized);
    }
  });
  it('lets newly pasted outline topics inherit the destination branch while free roots remain independent', () => {
    let d = format(tree(), 1, { fontSize: 28, width: 300 }, 'branch');
    d = applyCommand(d, {
      type: 'paste',
      parentId: d.topics[1]!.id,
      branch: parseOutlineText('Imported\n  Child').branch,
    });
    expect(styleResolver(d, env).resolve(d.topics.at(-1)!)).toMatchObject({ fontSize: 28, width: 300 });
    d = applyCommand(d, { type: 'add', parentId: null });
    expect(styleResolver(d, env).resolve(d.topics.at(-1)!)).toMatchObject({ fontSize: 16, width: 180 });
  });
  it('keeps preset default text contrast above WCAG AA on both application themes', () => {
    const luminance = (hex: string) => {
      const rgb = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
    };
    for (const theme of ['adaptive', 'paper', 'midnight'] as const) {
      const d = { ...tree(), theme };
      for (const environment of [
        env,
        { text: '#edf1f2', surface: '#202b34', background: '#192129', border: '#313e49' },
      ]) {
        const style = styleResolver(d, environment).resolve(d.topics[0]!);
        const a = luminance(style.color!),
          b = luminance(style.fill!);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('normalizes application shorthand colours before persisting a brush snapshot', () => {
    document.documentElement.style.setProperty('--surface', '#fff');
    expect(browserStyleEnvironment().surface).toBe('#ffffff');
  });
});
