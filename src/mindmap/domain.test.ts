import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  copyBranch,
  children,
  previewMove,
  importDocument,
  newDocument,
  validateDocument,
  type MindmapDocument,
  type Relationship,
} from './domain';
function add(d: MindmapDocument, parentId: string | null) {
  const next = applyCommand(d, { type: 'add', parentId });
  return { d: next, id: next.topics.at(-1)!.id };
}
describe('independent mindmap domain', () => {
  it('creates exactly one independent center and preserves document/topic name separation', () => {
    const d = newDocument(null);
    expect(d.topics).toHaveLength(1);
    expect(d.title).not.toBe(d.topics[0]!.text);
    expect(validateDocument(d)).toEqual(d);
  });
  it('rejects cycles and root moves without mutating input', () => {
    const a = add(newDocument(null), null);
    const b = add(a.d, a.id);
    expect(() => applyCommand(b.d, { type: 'move', ids: [a.id], parentId: b.id, index: 0 })).toThrow(/自身|后代/);
    expect(() => applyCommand(b.d, { type: 'move', ids: [b.d.rootId], parentId: a.id, index: 0 })).toThrow(/中心/);
    expect(b.d.topics.find((t) => t.id === a.id)!.parentId).toBe(null);
  });
  it('excludes duplicate descendants from deterministic multi-move and reorders siblings', () => {
    let d = newDocument(null);
    const a = add(d, d.rootId);
    const b = add(a.d, a.id);
    const c = add(b.d, d.rootId);
    d = applyCommand(c.d, { type: 'move', ids: [a.id, b.id], parentId: c.id, index: 0 });
    expect(d.topics.find((t) => t.id === a.id)!.parentId).toBe(c.id);
    expect(d.topics.find((t) => t.id === b.id)!.parentId).toBe(a.id);
    expect(validateDocument(d)).toEqual(d);
  });
  it('preserves current sibling order after earlier reorders rather than storage/selection order', () => {
    const d = newDocument(null),
      a = add(d, d.rootId),
      b = add(a.d, d.rootId),
      c = add(b.d, d.rootId),
      target = add(c.d, d.rootId);
    const reordered = applyCommand(target.d, { type: 'move', ids: [c.id], parentId: d.rootId, index: 0 });
    const command = previewMove(reordered, [a.id, c.id], target.id, 'child')!;
    expect(command.ids).toEqual([c.id, a.id]);
    expect(children(applyCommand(reordered, command), target.id).map((t) => t.id)).toEqual([c.id, a.id]);
    expect(previewMove(reordered, [a.id], 'missing', 'child')).toBeNull();
    expect(previewMove(reordered, [d.rootId], target.id, 'child')).toBeNull();
    expect(previewMove(reordered, [a.id], a.id, 'after')).toBeNull();
  });
  it('promotes children and removes affected relationships atomically', () => {
    const d = newDocument(null),
      a = add(d, d.rootId),
      b = add(a.d, a.id),
      c = add(b.d, d.rootId);
    const relationship: Relationship = {
      id: 'relation',
      mapId: d.id,
      sourceId: b.id,
      targetId: c.id,
      label: 'cross',
      direction: 'both',
      line: 'dashed',
      color: '#123456',
    };
    let next = applyCommand(c.d, { type: 'relationship', relationship });
    next = applyCommand(next, { type: 'delete', ids: [a.id], promote: true });
    expect(next.topics.find((t) => t.id === b.id)!.parentId).toBe(d.rootId);
    expect(next.relationships).toHaveLength(1);
    next = applyCommand(next, { type: 'delete', ids: [b.id], promote: false });
    expect(next.relationships).toHaveLength(0);
  });
  it('copies full branch, remaps internal relationship IDs and drops one-ended links', () => {
    const d = newDocument(null),
      a = add(d, d.rootId),
      b = add(a.d, a.id),
      c = add(b.d, a.id),
      other = add(c.d, d.rootId);
    let next = applyCommand(other.d, {
      type: 'relationship',
      relationship: {
        id: 'inside',
        mapId: d.id,
        sourceId: b.id,
        targetId: c.id,
        label: 'inside',
        direction: 'forward',
        line: 'solid',
        color: '#123456',
      },
    });
    next = applyCommand(next, {
      type: 'relationship',
      relationship: { ...next.relationships[0]!, id: 'outside', sourceId: a.id, targetId: other.id },
    });
    const branch = copyBranch(next, [a.id, b.id]);
    expect(branch.roots).toEqual([a.id]);
    expect(branch.omittedRelationships).toBe(1);
    const pasted = applyCommand(next, { type: 'paste', branch, parentId: d.rootId });
    expect(pasted.topics).toHaveLength(next.topics.length + 3);
    expect(pasted.relationships).toHaveLength(3);
    const copy = pasted.relationships.at(-1)!;
    expect([b.id, c.id]).not.toContain(copy.sourceId);
    expect([b.id, c.id]).not.toContain(copy.targetId);
    expect(next.relationships).toHaveLength(2);
  });
  it('folds without deleting descendants and preserves all exchange semantics', () => {
    const d = newDocument(null),
      a = add(d, d.rootId),
      b = add(a.d, a.id);
    const folded = applyCommand(b.d, {
      type: 'topics',
      ids: [a.id],
      patch: { collapsed: true, note: '纯文本 <script> 不执行' },
      style: { fill: '#123456' },
    });
    const imported = importDocument({ format: 'mosaicmind-mindmap', formatVersion: 1, document: folded }, 'target');
    expect(imported.id).not.toBe(d.id);
    expect(imported.projectId).toBe('target');
    expect(imported.topics.map((t) => [t.text, t.note, t.collapsed, t.style])).toEqual(
      folded.topics.map((t) => [t.text, t.note, t.collapsed, t.style]),
    );
    expect(imported.topics).toHaveLength(3);
  });
  it.each(['cycle', 'endpoint', 'style', 'version', 'overflow'])('rejects malicious %s exchange', (kind) => {
    const d = newDocument(null),
      a = add(d, d.rootId),
      b = add(a.d, a.id);
    const raw: unknown = structuredClone({ format: 'mosaicmind-mindmap', formatVersion: 1, document: b.d });
    const v = raw as { formatVersion: number; document: Record<string, unknown> };
    if (kind === 'version') v.formatVersion = 2;
    if (kind === 'style') (v.document.topics as { style: object }[])[0]!.style = { css: 'url(x)' };
    if (kind === 'cycle') {
      const ts = v.document.topics as { id: string; parentId: string | null }[];
      ts[1]!.parentId = ts[2]!.id;
    }
    if (kind === 'endpoint')
      v.document.relationships = [
        {
          id: 'r',
          mapId: d.id,
          sourceId: 'missing',
          targetId: b.id,
          label: '',
          direction: 'none',
          line: 'solid',
          color: '#123456',
        },
      ];
    if (kind === 'overflow') v.document.topics = Array.from({ length: 5001 }, () => b.d.topics[0]);
    expect(() => importDocument(raw, null)).toThrow();
  });
});
