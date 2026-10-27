// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCommand, newDocument } from './domain';
import { exportScope, defaultExportOptions, paperSize, planPrintPages, EXPORT_BUDGET } from './exportPlan';
import { prepareExportScene, renderMapSvg } from './export';
const theme = { text: '#20334a', surface: '#ffffff', background: '#f3f6fa', border: '#ccd8e5' };
function tree() {
  let d = newDocument(null);
  d = applyCommand(d, { type: 'add', parentId: d.rootId });
  const a = d.topics.at(-1)!;
  d = applyCommand(d, { type: 'add', parentId: a.id });
  const child = d.topics.at(-1)!;
  d = applyCommand(d, { type: 'add', parentId: d.rootId });
  const b = d.topics.at(-1)!;
  d = applyCommand(d, { type: 'add', parentId: null });
  const free = d.topics.at(-1)!;
  d = applyCommand(d, {
    type: 'relationship',
    relationship: {
      id: 'cross',
      mapId: d.id,
      sourceId: child.id,
      targetId: b.id,
      label: '跨越范围',
      direction: 'forward',
      line: 'dashed',
      color: '#123456',
      routing: { kind: 'curve', bend: 400 },
    },
  });
  d = applyCommand(d, { type: 'topics', ids: [a.id], patch: { collapsed: true } });
  return { d, a, child, b, free };
}
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: (text: string) => ({ width: text.length * 8 }),
  } as CanvasRenderingContext2D);
});
afterEach(() => vi.restoreAllMocks());
describe('visual export scopes and printable page plans', () => {
  it('keeps actual collapsed state including temporary navigation overrides without mutating the source', () => {
    const { d, a, child } = tree(),
      before = JSON.stringify(d),
      options = defaultExportOptions();
    const scope = exportScope(d, options);
    expect(scope.ids.has(child.id)).toBe(false);
    expect(scope.omittedTopics).toBe(1);
    expect(scope.crossing).toBe(1);
    const current = renderMapSvg(d, theme, options);
    expect(current.svg).not.toContain(`data-topic-id="${child.id}"`);
    expect(current.svg).not.toContain('跨越范围');
    const temporary = renderMapSvg(d, theme, { ...options, folds: { [a.id]: false } });
    expect(temporary.scope.ids.has(child.id)).toBe(true);
    expect(temporary.svg).toContain('跨越范围');
    const expanded = renderMapSvg(d, theme, { ...options, scope: 'expanded' });
    expect(expanded.scope.omittedTopics).toBe(0);
    expect(expanded.scope.omittedRelationships).toBe(0);
    expect(JSON.stringify(d)).toBe(before);
  });
  it('unions multiple full subtrees, removes descendant duplicate selections and includes selected free roots', () => {
    const { d, a, child, b, free } = tree(),
      options = { ...defaultExportOptions(), scope: 'selection' as const, selection: [a.id, child.id, free.id] };
    const scope = exportScope(d, options);
    expect(scope.roots).toEqual([a.id, free.id]);
    expect(scope.ids.size).toBe(3);
    expect(scope.omittedRelationships).toBe(1);
    expect(scope.crossing).toBe(1);
    const partial = renderMapSvg(d, theme, options);
    expect(partial.svg).toContain(`data-topic-id="${child.id}"`);
    expect(partial.svg).toContain(`data-topic-id="${free.id}"`);
    expect(partial.svg).not.toContain(`data-topic-id="${d.rootId}"`);
    const combined = renderMapSvg(d, theme, { ...options, selection: [a.id, b.id] });
    expect(combined.scope.relationships).toHaveLength(1);
    expect(combined.svg).toContain('跨越范围');
    expect(() => exportScope(d, { ...options, selection: [] })).toThrow('选择');
  });
  it('includes relation control points and chinese labels in export bounds', () => {
    const { d } = tree();
    d.relationships[0]!.label = '中文关联标签'.repeat(8);
    const scene = renderMapSvg(d, theme, { ...defaultExportOptions(), scope: 'expanded' });
    expect(scene.width).toBeGreaterThan(400);
    expect(scene.svg).toContain('中文关联标签');
    expect(scene.svg).toContain(' Q');
  });
  it('paginates long Chinese nodes whole, assigns each node exactly once and maintains readable physical font sizes', () => {
    let d = newDocument(null);
    d = applyCommand(d, {
      type: 'topics',
      ids: [d.rootId],
      patch: { text: '中文长文本需要完整保留，不应随意截断。'.repeat(8) },
    });
    for (let i = 0; i < 30; i++) d = applyCommand(d, { type: 'add', parentId: d.rootId });
    const options = { ...defaultExportOptions(), scope: 'expanded' as const, pdfMode: 'pages' as const };
    const scene = renderMapSvg(d, theme, options),
      fonts = new Map(d.topics.map((t) => [t.id, 16]));
    const pages = planPrintPages(scene.bounds, scene.positions, fonts, options);
    expect(pages.length).toBeGreaterThan(1);
    const seen: string[] = [];
    for (const page of pages) {
      const svg = renderMapSvg(d, theme, options, page).svg;
      for (const id of page.nodeIds) {
        seen.push(id);
        const node = scene.positions.find((n) => n.id === id)!;
        expect(node.x).toBeGreaterThanOrEqual(page.rect.x);
        expect(node.x + node.width).toBeLessThanOrEqual(page.rect.x + page.rect.width);
        expect(node.y).toBeGreaterThanOrEqual(page.rect.y);
        expect(node.y + node.height).toBeLessThanOrEqual(page.rect.y + page.rect.height);
        expect((16 * page.scale * 72) / 25.4).toBeGreaterThanOrEqual(EXPORT_BUDGET.minPoints);
        expect(svg).toContain(`data-topic-id="${id}"`);
      }
    }
    expect(new Set(seen).size).toBe(d.topics.length);
    expect(seen.length).toBe(d.topics.length);
    const rootPage = pages.find((p) => p.nodeIds.has(d.rootId))!;
    expect(renderMapSvg(d, theme, options, rootPage).svg.match(/中文长文本/g)?.length).toBeGreaterThan(1);
  });
  it('enforces page limits and rejects nodes that cannot fit at readable size', () => {
    const options = { ...defaultExportOptions(), pdfMode: 'pages' as const };
    expect(() => planPrintPages({ x: 0, y: 0, width: 1e7, height: 1e7 }, [], new Map(), options)).toThrow('64 页');
    const { d } = tree();
    const scene = renderMapSvg(d, theme, { ...options, scope: 'expanded' }),
      node = { ...scene.positions[0]!, height: 3000 };
    expect(() =>
      planPrintPages({ x: 0, y: 0, width: 600, height: 3200 }, [node], new Map([[node.id, 16]]), options),
    ).toThrow('8pt');
    expect(() => paperSize({ ...options, margin: 40 })).toThrow('页边距');
    expect(paperSize({ ...options, paper: 'a3', orientation: 'portrait' })).toEqual({ width: 297, height: 420 });
    expect(paperSize({ ...options, paper: 'letter', orientation: 'landscape' })).toEqual({
      width: 279.4,
      height: 215.9,
    });
  });
  it('keeps relationship labels whole on one page and retains connector paths on intermediate pages', () => {
    const { d } = tree();
    d.relationships[0]!.label = '中文关系标签需要完整保留'.repeat(12);
    const options = { ...defaultExportOptions(), scope: 'expanded' as const, pdfMode: 'pages' as const };
    const scene = prepareExportScene(d, theme, options);
    const pages = planPrintPages(
      scene.bounds,
      scene.positions,
      new Map(d.topics.map((t) => [t.id, 16])),
      options,
      scene.labels,
    );
    expect(pages.length).toBeGreaterThan(1);
    const labelPages = pages.filter((page) => page.labelIds.has('cross'));
    expect(labelPages).toHaveLength(1);
    const page = labelPages[0]!,
      label = scene.labels[0]!;
    expect(page.rect.y).toBeLessThanOrEqual(label.y);
    expect(page.rect.y + page.rect.height).toBeGreaterThanOrEqual(label.y + label.height);
    expect((label.fontSize * page.scale * 72) / 25.4).toBeGreaterThanOrEqual(8);
    const text = new DOMParser().parseFromString(scene.render(page).svg, 'image/svg+xml').documentElement.textContent;
    expect(text).toContain(d.relationships[0]!.label);
    const emptyPage = { ...pages[0]!, nodeIds: new Set<string>(), labelIds: new Set<string>() };
    const fragment = scene.render(emptyPage).svg;
    expect(fragment).toContain(' C'); // Tree lines also continue through pages with no endpoints.
    expect(fragment).toContain(' Q');
    expect(fragment).not.toContain('中文关系标签');
  });
});
