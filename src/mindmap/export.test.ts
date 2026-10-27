import { relationGeometry } from './relationships';
import { measureTopics } from './measure';
import { computeLayout } from './layout';
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCommand, newDocument, validateDocument } from './domain';
import { renderMapSvg } from './export';
import { readBackground } from './background';

const theme = { text: '#123456', surface: '#ffffff', background: '#f8fafc', border: '#dddddd' };
afterEach(() => vi.restoreAllMocks());
describe('complete map export and portable styling', () => {
  it('exports collapsed/offscreen nodes, escaped text and relationships without changing the source', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (s: string) => ({ width: s.length * 8 }),
    } as CanvasRenderingContext2D);
    let d = newDocument(null);
    d = applyCommand(d, { type: 'add', parentId: d.rootId });
    const a = d.topics.at(-1)!;
    d = applyCommand(d, { type: 'add', parentId: d.rootId });
    const b = d.topics.at(-1)!;
    d = applyCommand(d, { type: 'topics', ids: [d.rootId], patch: { collapsed: true } });
    d = applyCommand(d, {
      type: 'topics',
      ids: [a.id],
      patch: { text: '<script>& 中文' },
      style: { shape: 'diamond' },
    });
    d = applyCommand(d, {
      type: 'relationship',
      relationship: {
        id: 'r',
        mapId: d.id,
        sourceId: a.id,
        targetId: b.id,
        label: '关系 & 备注',
        color: '#abcdef',
        direction: 'both',
        line: 'dashed',
      },
    });
    const before = JSON.stringify(d);
    const result = renderMapSvg(d, theme);
    const svg = new DOMParser().parseFromString(result.svg, 'image/svg+xml');
    expect(svg.querySelector('parsererror')).toBeNull();
    expect(svg.querySelectorAll('g')).toHaveLength(3);
    expect(svg.querySelector('polygon')).not.toBeNull();
    expect(svg.querySelector('script')).toBeNull();
    expect(svg.documentElement.textContent).toContain('<script>& 中文');
    expect(svg.documentElement.textContent).toContain('关系 & 备注');
    expect(result.svg).toContain('marker-start="url(#arrow0)"');
    expect(result.width).toBeGreaterThan(200);
    expect(JSON.stringify(d)).toBe(before);
  });
  it('round trips new styling, rejects remote backgrounds and keeps legacy documents unchanged', () => {
    const d = newDocument(null);
    expect(validateDocument(d)).toEqual(d);
    const extended = applyCommand(d, { type: 'topics', ids: [d.rootId], patch: {}, style: { shape: 'ellipse' } });
    extended.backgroundImage = { data: 'data:image/png;base64,aGVsbG8=', fit: 'contain', opacity: 40 };
    expect(validateDocument(JSON.parse(JSON.stringify(extended)))).toEqual(extended);
    expect(() =>
      validateDocument({
        ...extended,
        backgroundImage: { ...extended.backgroundImage, data: 'https://example.com/private.png' },
      }),
    ).toThrow();
    expect(() =>
      validateDocument({ ...extended, backgroundImage: { ...extended.backgroundImage, opacity: 101 } }),
    ).toThrow();
  });
  it('refuses active SVG and oversized image files before decoding', async () => {
    await expect(readBackground(new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }))).rejects.toThrow('请选择');
    await expect(
      readBackground(new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'x.png', { type: 'image/png' })),
    ).rejects.toThrow('8 MiB');
  });
});

describe('shared relationship export geometry', () => {
  it.each(['straight', 'curve', 'elbow'] as const)(
    'exports %s routing with matching label anchors and bounds while preserving arrows, dashes and colours',
    (kind) => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        measureText: (text: string) => ({ width: text.length * 8 }),
      } as CanvasRenderingContext2D);
      let d = newDocument(null);
      d = applyCommand(d, { type: 'add', parentId: d.rootId });
      d = applyCommand(d, { type: 'add', parentId: d.rootId });
      const relation = {
        id: 'route',
        mapId: d.id,
        sourceId: d.topics[1]!.id,
        targetId: d.topics[2]!.id,
        label: '弯曲关系',
        color: '#345678',
        direction: 'both' as const,
        line: 'dashed' as const,
        routing: { kind, bend: 400 },
      };
      d = applyCommand(d, { type: 'relationship', relationship: relation });
      const snapshot = JSON.stringify(d);
      const positions = computeLayout({
        mapId: d.id,
        sessionId: 'test',
        localVersion: 0,
        requestId: 0,
        measurementVersion: 0,
        layout: d.layout,
        gap: d.gap,
        topics: measureTopics(d),
      }).positions;
      const a = positions.find((p) => p.id === relation.sourceId)!,
        b = positions.find((p) => p.id === relation.targetId)!;
      const geometry = relationGeometry(relation, a, b);
      const result = renderMapSvg(d, theme),
        svg = new DOMParser().parseFromString(result.svg, 'image/svg+xml');
      const path = [...svg.querySelectorAll('path')].find((p) => p.getAttribute('stroke') === relation.color)!;
      expect(path.getAttribute('d')).toBe(geometry.path);
      expect(path.getAttribute('stroke-dasharray')).toBe('6 5');
      expect(path.getAttribute('marker-start')).toBe('url(#arrow0)');
      expect(path.getAttribute('marker-end')).toBe('url(#arrow0)');
      const label = [...svg.querySelectorAll('text')].find((t) => t.textContent === relation.label)!;
      expect(+label.getAttribute('x')!).toBe(geometry.label.x);
      expect(+label.getAttribute('y')!).toBe(geometry.label.y);
      const [left, top, width, height] = svg.documentElement.getAttribute('viewBox')!.split(' ').map(Number);
      for (const p of geometry.bounds) {
        expect(p.x).toBeGreaterThan(left!);
        expect(p.x).toBeLessThan(left! + width!);
        expect(p.y).toBeGreaterThan(top!);
        expect(p.y).toBeLessThan(top! + height!);
      }
      expect(JSON.stringify(d)).toBe(snapshot);
    },
  );
});
