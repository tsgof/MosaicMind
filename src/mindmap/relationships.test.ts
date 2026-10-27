import { describe, expect, it } from 'vitest';
import { applyCommand, newDocument, validateDocument, importDocument, type Relationship } from './domain';
import { endpointError, relatedDirection, relationGeometry, relationVisibility } from './relationships';
export function relationFixture() {
  let d = newDocument(null);
  const ids: Record<string, string> = { root: d.rootId };
  for (const [name, parent] of [
    ['a', 'root'],
    ['b', 'root'],
    ['c', 'a'],
    ['d', 'c'],
    ['e', 'a'],
    ['f', 'b'],
  ] as const) {
    d = applyCommand(d, { type: 'add', parentId: ids[parent]! });
    ids[name] = d.topics.at(-1)!.id;
  }
  for (const [i, [source, target]] of [
    ['d', 'f'],
    ['d', 'e'],
    ['a', 'd'],
    ['c', 'f'],
    ['e', 'f'],
    ['a', 'b'],
  ].entries()) {
    d = applyCommand(d, {
      type: 'relationship',
      relationship: {
        id: `r${i}`,
        mapId: d.id,
        sourceId: ids[source!]!,
        targetId: ids[target!]!,
        label: `关系${i}`,
        direction: 'forward',
        line: 'dashed',
        color: '#123456',
      },
    });
  }
  return { d, ids };
}
describe('relationship visibility, validation and portable routing', () => {
  it('deduplicates nested hidden relationships at the outermost visible collapsed owner and counts internal once', () => {
    const { d, ids } = relationFixture();
    const v = relationVisibility(d, { [ids.a!]: true, [ids.b!]: true, [ids.c!]: true });
    expect(v.hidden.map((r) => r.id)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4']);
    expect(v.counts.get(ids.a!)).toEqual({ total: 5, internal: 2 });
    expect(v.counts.get(ids.b!)).toEqual({ total: 3, internal: 0 });
    expect(v.counts.has(ids.c!)).toBe(false);
    expect(v.visible.has(ids.d!)).toBe(false);
    const expanded = relationVisibility(d, { [ids.c!]: true, [ids.b!]: true });
    expect(expanded.counts.get(ids.c!)).toEqual({ total: 3, internal: 0 });
    const root = relationVisibility(d, { [d.rootId]: true, [ids.a!]: true, [ids.c!]: true });
    expect(root.counts.get(d.rootId)).toEqual({ total: 6, internal: 6 });
    expect(root.counts.size).toBe(1);
    expect(root.hidden).toHaveLength(6);
    expect(relationVisibility(d).hidden).toHaveLength(0);
  });
  it('classifies incoming, outgoing, undirected, bidirectional and selection-internal relationships', () => {
    const { d } = relationFixture(),
      r = d.relationships[0]!;
    expect(relatedDirection(r, new Set([r.sourceId]))).toBe('出向');
    expect(relatedDirection(r, new Set([r.targetId]))).toBe('入向');
    expect(relatedDirection(r, new Set([r.sourceId, r.targetId]))).toBe('选区内部有向');
    expect(relatedDirection({ ...r, direction: 'both' }, new Set([r.sourceId]))).toBe('双向');
    expect(relatedDirection({ ...r, direction: 'none' }, new Set([r.sourceId]))).toBe('无向');
  });
  it('rejects self loops, missing endpoints, cross-document and direct parent-child connections before committing', () => {
    const { d, ids } = relationFixture(),
      r = d.relationships[0]!;
    for (const patch of [
      { targetId: r.sourceId },
      { targetId: 'missing' },
      { mapId: 'other' },
      { sourceId: ids.a!, targetId: ids.c! },
    ]) {
      expect(endpointError(d, { ...r, ...patch })).toBeTruthy();
      expect(() => applyCommand(d, { type: 'relationship', relationship: { ...r, ...patch } })).toThrow();
    }
    expect(endpointError(d, r)).toBeNull();
  });
  it.each(['straight', 'curve', 'elbow'] as const)(
    'round trips %s routing without adding fields to legacy relationships',
    (kind) => {
      const { d } = relationFixture(),
        old = JSON.stringify(d);
      expect(validateDocument(JSON.parse(old))).toEqual(d);
      expect(d.relationships[0]!.routing).toBeUndefined();
      const updated = applyCommand(d, {
        type: 'relationship',
        relationship: { ...d.relationships[0]!, routing: { kind, bend: -170 } },
      });
      expect(validateDocument(JSON.parse(JSON.stringify(updated)))).toEqual(updated);
      const copy = importDocument({ format: 'mosaicmind-mindmap', formatVersion: 1, document: updated }, null);
      expect(copy.relationships[0]!.routing).toEqual({ kind, bend: -170 });
      expect(JSON.stringify(d)).toBe(old);
      for (const routing of [
        { kind: 'unknown', bend: 0 },
        { kind, bend: 401 },
        { kind, bend: NaN },
        { kind, bend: 0, x: 10 },
      ]) {
        expect(() => validateDocument({ ...d, relationships: [{ ...d.relationships[0]!, routing }] })).toThrow();
      }
    },
  );
  it.each(['straight', 'curve', 'elbow'] as const)(
    'anchors %s routing to resized/moved endpoint boxes and translates without stale absolute control points',
    (kind) => {
      const { d } = relationFixture();
      const r: Relationship = { ...d.relationships[0]!, routing: { kind, bend: 120 } };
      const a = { x: 0, y: 0, width: 180, height: 60, shape: 'diamond' },
        b = { x: 500, y: 180, width: 220, height: 80, shape: 'ellipse' };
      const original = relationGeometry(r, a, b),
        moved = relationGeometry(r, { ...a, x: a.x + 50, y: a.y - 20 }, { ...b, x: b.x + 50, y: b.y - 20 });
      expect(moved.label.x).toBeCloseTo(original.label.x + 50);
      expect(moved.label.y).toBeCloseTo(original.label.y - 20);
      original.bounds.forEach((p, i) => {
        expect(moved.bounds[i]!.x).toBeCloseTo(p.x + 50);
        expect(moved.bounds[i]!.y).toBeCloseTo(p.y - 20);
      });
      expect(original.path).toContain(kind === 'curve' ? 'Q' : 'L');
      expect(relationGeometry(r, a, { ...b, x: -500, y: 350 }).path).not.toContain('NaN');
      expect(relationGeometry(r, a, a).path).not.toContain('NaN');
    },
  );
});
