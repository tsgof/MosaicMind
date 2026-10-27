import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemMindmapClipboard, type ClipboardRecord, type SystemClipboardPort } from './clipboard';
import { applyCommand, children, newDocument, type MindmapDocument } from './domain';
import { branchText, parseOutlineText, CLIPBOARD_LIMITS, branchPreview } from './outlineText';
import { MindmapWorkspace } from './workspace';
import type { MindmapRepository, Checkpoint } from './repository';
class FakeClipboard implements SystemClipboardPort {
  record: ClipboardRecord = { text: '', token: null, sequence: 1 };
  failRead = false;
  failWrite = false;
  async read() {
    if (this.failRead) throw Error('clipboard permission denied');
    return { ...this.record };
  }
  async write(text: string, token: string) {
    if (this.failWrite) throw Error('clipboard busy');
    this.record = { text, token, sequence: this.record.sequence + 1 };
    return { ...this.record };
  }
  external(text: string) {
    this.record = { text, token: null, sequence: this.record.sequence + 1 };
  }
}
const workspaces: MindmapWorkspace[] = [];
afterEach(() => {
  workspaces.splice(0).forEach((w) => w.dispose());
  vi.useRealTimers();
});
function fixture() {
  let d = newDocument(null);
  for (const text of ['A', 'B', 'C']) {
    d = applyCommand(d, { type: 'add', parentId: d.rootId });
    d.topics.at(-1)!.text = text;
  }
  const a = d.topics[1]!,
    b = d.topics[2]!,
    c = d.topics[3]!;
  d = applyCommand(d, { type: 'add', parentId: a.id });
  d.topics.at(-1)!.text = 'child';
  d.topics[1]!.style = { ...d.topics[1]!.style, bold: true, shape: 'diamond' };
  d.topics[1]!.note = '备注';
  d = applyCommand(d, {
    type: 'relationship',
    relationship: {
      id: 'cross',
      mapId: d.id,
      sourceId: a.id,
      targetId: b.id,
      label: 'relation',
      direction: 'forward',
      line: 'solid',
      color: '#123456',
    },
  });
  return { d, a, b, c };
}
async function setup(document?: MindmapDocument) {
  vi.useFakeTimers();
  const f = fixture(),
    d = document ?? f.d,
    other = newDocument(null),
    records = new Map([
      [d.id, d],
      [other.id, other],
    ]);
  const checkpoints: Checkpoint[] = [];
  const port = {
    checkpoint: async (record: Checkpoint) => {
      checkpoints.push(structuredClone(record));
    },
    receipt: async () => null,
    commit: async () => {
      throw Error('disk full');
    },
    load: async (id: string) => ({ document: records.get(id)!, revision: 1, deletedAt: null }),
    view: async () => null,
  } as unknown as MindmapRepository;
  const w = new MindmapWorkspace(port);
  workspaces.push(w);
  await w.open(d.id);
  w.select([f.a.id]);
  const os = new FakeClipboard(),
    clip = new SystemMindmapClipboard(os);
  return { ...f, d, w, os, clip, other, checkpoints };
}
describe('indented outline text', () => {
  it.each(['A\n  B\n    C\n  D\nE', 'A\r\n\tB\r\n\t\tC\r\n\tD\r\nE'])(
    'parses explicit units and multiple roots: %s',
    (text) => {
      const { branch, maxDepth } = parseOutlineText(text);
      expect(branch.roots).toHaveLength(2);
      expect(branch.topics.map((t) => t.parentId)).toEqual([null, 'clip_0', 'clip_1', 'clip_0', null]);
      expect(maxDepth).toBe(3);
    },
  );
  it('ignores blank lines without resetting parent context, retaining Unicode and exact label whitespace through quoting', () => {
    const parsed = parseOutlineText('\uFEFFA\n\n  "中😀\\n第二行\\t\\\\"\n \t \n  ""');
    expect(parsed.blankLines).toBe(2);
    expect(parsed.branch.topics.map((t) => t.text)).toEqual(['A', '中😀\n第二行\t\\', '']);
    expect(parseOutlineText(branchText(parsed.branch, 'plain')).branch.topics.map((t) => t.text)).toEqual(
      parsed.branch.topics.map((t) => t.text),
    );
  });
  it.each([' A', '  A', 'A\n   B', 'A\n    B', 'A\n \tB', 'A\n\tB\n  C', 'A\rB', 'A\0B', '"unterminated', '\n\t\n'])(
    'rejects malformed text without guessing: %j',
    (text) => expect(() => parseOutlineText(text)).toThrow(),
  );
  it('escapes Markdown syntax, HTML, multiline labels and backslashes while preserving hierarchy', () => {
    const parsed = parseOutlineText('"# [a](b) *bold* \\"quote\\" \\\\ <x>&\\nnext"\n  "- child"');
    const text = branchText(parsed.branch, 'markdown');
    expect(text).toContain('- \\# \\[a\\]\\(b\\) \\*bold\\*');
    expect(text).toContain('&lt;x&gt;&amp;<br />next');
    expect(text).toContain('  - \\- child');
    expect(text).toContain('\\\\');
  });
  it('enforces byte/node/depth/per-topic limits at exact boundaries', () => {
    expect(() => parseOutlineText('中'.repeat(CLIPBOARD_LIMITS.bytes / 3 + 1))).toThrow(/256 KiB/);
    expect(parseOutlineText(Array.from({ length: 1000 }, () => 'x').join('\n')).branch.topics).toHaveLength(1000);
    expect(() => parseOutlineText(Array.from({ length: 1001 }, () => 'x').join('\n'))).toThrow(/1000/);
    expect(parseOutlineText(Array.from({ length: 32 }, (_, i) => '\t'.repeat(i) + 'x').join('\n')).maxDepth).toBe(32);
    expect(() => parseOutlineText(Array.from({ length: 33 }, (_, i) => '\t'.repeat(i) + 'x').join('\n'))).toThrow(/32/);
    expect(parseOutlineText('x'.repeat(4096)).branch.topics[0]!.text).toHaveLength(4096);
    expect(() => parseOutlineText('x'.repeat(4097))).toThrow(/4096/);
  });
  it('preserves Unicode separators and rejects escaped unpaired surrogates', () => {
    expect(parseOutlineText('before\u2028after').branch.topics[0]!.text).toBe('before\u2028after');
    expect(() => parseOutlineText('"\\ud800"')).toThrow(/Unicode/);
    expect(() => parseOutlineText('"\\udc00"')).toThrow(/Unicode/);
  });
  it('bounds only the display preview without truncating the committed data', () => {
    const { branch } = parseOutlineText(
      Array.from({ length: 100 }, (_, i) => '"' + String(i) + ' ' + 'a'.repeat(300) + '"').join('\n'),
    );
    expect(branchPreview(branch).split('\n')).toHaveLength(80);
    expect(branchPreview(branch).length).toBeLessThan(20000);
    expect(branch.topics[0]!.text.length).toBeGreaterThan(300);
  });
});
describe('system clipboard priority and fixed paste plans', () => {
  it('restores style/notes/internal relations for multiple ordered roots and creates one undo unit', async () => {
    const { w, d, a, b, c, clip } = await setup();
    w.command({ type: 'move', ids: [b.id], parentId: d.rootId, index: 0 });
    w.select([a.id, b.id]);
    await clip.write(w.get()!, 'markdown');
    w.select([c.id]);
    const before = w.get()!.document,
      history = w.get()!.history.length;
    const plan = await clip.prepare(w, c.id);
    expect(plan.kind).toBe('copy');
    expect(w.get()!.document).toBe(before);
    plan.commit(w);
    expect(children(w.get()!.document, c.id).map((t) => t.text)).toEqual(['B', 'A']);
    const copied = w.get()!.document.topics.find((t) => t.parentId === c.id && t.text === 'A')!;
    expect(copied.style).toEqual(before.topics.find((t) => t.id === a.id)!.style);
    expect(copied.note).toBe('备注');
    expect(w.get()!.document.relationships).toHaveLength(2);
    expect(w.get()!.history).toHaveLength(history + 1);
    w.history(false);
    expect(w.get()!.document).toEqual(before);
  });
  it.each(['sequence', 'token', 'text'] as const)(
    'external %s change overrides the old structured cache',
    async (field) => {
      const { w, a, c, clip, os } = await setup();
      await clip.write(w.get()!);
      if (field === 'sequence') os.record.sequence++;
      if (field === 'token') os.record.token = 'foreign';
      if (field === 'text') os.record.text = 'External\n  child';
      w.select([c.id]);
      const before = w.get()!.document,
        plan = await clip.prepare(w, c.id);
      expect(plan.kind).toBe('text');
      expect(w.get()!.document).toBe(before);
      plan.commit(w);
      expect(w.get()!.document.topics.find((t) => t.parentId === c.id)!.style.bold).toBe(false);
      expect(w.get()!.document.topics.find((t) => t.id === a.id)!.style.bold).toBe(true);
    },
  );
  it('does not fall back to cached branches on failed reads or failed cut writes', async () => {
    const { w, d, c, clip, os } = await setup();
    await clip.write(w.get()!);
    os.failWrite = true;
    await expect(clip.write(w.get()!, 'plain', true)).rejects.toThrow(/busy/);
    expect(w.get()!.document).toBe(d);
    os.failRead = true;
    w.select([c.id]);
    await expect(clip.prepare(w, c.id)).rejects.toThrow(/permission/);
    expect(w.get()!.document).toBe(d);
    expect(w.get()!.history).toHaveLength(0);
  });
  it('defers same-map cut deletion until one move, preserves legal cross relations, consumes cut once', async () => {
    const { w, d, a, c, clip } = await setup();
    await clip.write(w.get()!, 'plain', true);
    expect(w.get()!.document).toBe(d);
    w.select([c.id]);
    const plan = await clip.prepare(w, c.id);
    expect(plan.kind).toBe('move');
    plan.commit(w);
    expect(w.get()!.document.topics.find((t) => t.id === a.id)!.parentId).toBe(c.id);
    expect(w.get()!.document.relationships).toEqual(d.relationships);
    expect(w.get()!.history).toHaveLength(1);
    w.history(false);
    expect(w.get()!.document).toEqual(d);
    w.select([c.id]);
    expect((await clip.prepare(w, c.id)).kind).toBe('text');
  });
  it('rejects stale cuts even when undo returns the exact source object', async () => {
    const { w, d, a, c, clip } = await setup();
    await clip.write(w.get()!, 'plain', true);
    w.command({ type: 'topics', ids: [a.id], patch: { text: 'edited' } });
    w.history(false);
    expect(w.get()!.document).toBe(d);
    w.select([c.id]);
    await expect(clip.prepare(w, c.id)).rejects.toThrow(/来源|版本/);
    expect(w.get()!.document).toBe(d);
  });
  it('cross-document cut requires confirmation as copy and never edits or deletes the source', async () => {
    const { w, d, a, other, clip } = await setup();
    await clip.write(w.get()!, 'plain', true);
    await w.open(other.id);
    w.select([other.rootId]);
    const plan = await clip.prepare(w, other.rootId);
    expect(plan.kind).toBe('crossCopy');
    expect(plan.branch.omittedRelationships).toBe(1);
    expect(w.get()!.version).toBe(0);
    plan.commit(w);
    expect(w.get(d.id)!.document).toBe(d);
    expect(w.get(d.id)!.history).toHaveLength(0);
    expect(w.get()!.history).toHaveLength(1);
    w.history(false);
    expect(w.get()!.document).toBe(other);
    expect(w.get(d.id)!.document.topics.some((t) => t.id === a.id)).toBe(true);
  });
  it('keeps the source and target recovery draft when a cross-document copy cannot save', async () => {
    const { w, d, other, clip, checkpoints } = await setup();
    await clip.write(w.get()!, 'plain', true);
    await w.open(other.id);
    w.select([other.rootId]);
    (await clip.prepare(w, other.rootId)).commit(w);
    const copied = w.get()!.document;
    expect(await w.save()).toBe(false);
    expect(w.get()!.phase).toBe('unknown');
    expect(w.get()!.document).toBe(copied);
    expect(w.get(d.id)!.document).toBe(d);
    expect(w.get(d.id)!.history).toHaveLength(0);
    expect(checkpoints.at(-1)!.document).toEqual(copied);
    expect(checkpoints.at(-1)!.pending!.value.snapshot).toEqual(copied);
  });
  it('rejects late reads after a map switch and rejects a changed target after preview', async () => {
    const { w, d, c, other, clip, os } = await setup();
    w.select([c.id]);
    let release!: (r: ClipboardRecord) => void;
    vi.spyOn(os, 'read').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const pending = clip.prepare(w, c.id);
    await w.open(other.id);
    release({ text: 'External', token: null, sequence: 2 });
    await expect(pending).rejects.toThrow(/目标/);
    expect(w.get(d.id)!.document).toBe(d);
    await w.open(d.id);
    w.select([c.id]);
    os.external('External');
    const plan = await clip.prepare(w, c.id);
    w.command({ type: 'topics', ids: [c.id], patch: { text: 'changed target' } });
    const changed = w.get()!.document;
    expect(() => plan.commit(w)).toThrow(/目标/);
    expect(w.get()!.document).toBe(changed);
  });
  it('preserves input and history on malformed or oversized external text', async () => {
    const { w, d, c, clip, os } = await setup();
    w.select([c.id]);
    for (const text of ['A\n    B', 'x'.repeat(256 * 1024 + 1), Array.from({ length: 1001 }, () => 'A').join('\n')]) {
      os.external(text);
      await expect(clip.prepare(w, c.id)).rejects.toThrow();
      expect(w.get()!.document).toBe(d);
      expect(w.get()!.history).toHaveLength(0);
    }
  });
  it('rechecks the source at cross-map confirmation and leaves both maps untouched on failure', async () => {
    const { w, d, a, other, clip } = await setup();
    await clip.write(w.get()!, 'plain', true);
    await w.open(other.id);
    w.select([other.rootId]);
    const plan = await clip.prepare(w, other.rootId);
    w.command({ type: 'topics', ids: [a.id], patch: { text: 'source changed' } }, null, d.id);
    const changed = w.get(d.id)!.document;
    expect(() => plan.commit(w)).toThrow(/来源/);
    expect(w.get()!.document).toBe(other);
    expect(w.get(d.id)!.document).toBe(changed);
  });
  it('failed same-map moves preserve all data and allow retry at a valid parent', async () => {
    const { w, d, b, c, clip } = await setup();
    await clip.write(w.get()!, 'plain', true);
    w.select([b.id]);
    const invalid = await clip.prepare(w, b.id);
    expect(() => invalid.commit(w)).toThrow(/父子|关系/);
    expect(w.get()!.document).toBe(d);
    expect(w.get()!.history).toHaveLength(0);
    w.select([c.id]);
    (await clip.prepare(w, c.id)).commit(w);
    expect(w.get()!.history).toHaveLength(1);
  });
  it('serializes writes so an older native completion cannot overwrite the newer requested copy', async () => {
    const { w, a, b, c, clip, os } = await setup();
    let release!: (r: ClipboardRecord) => void;
    let oldRecord!: ClipboardRecord;
    const write = vi.spyOn(os, 'write').mockImplementationOnce(async (text, token) => {
      oldRecord = { text, token, sequence: 2 };
      return new Promise((resolve) => {
        release = resolve;
      });
    });
    const first = clip.write(w.get()!).catch((error: unknown) => error);
    await Promise.resolve();
    await Promise.resolve();
    w.select([b.id]);
    const second = clip.write(w.get()!);
    expect(write).toHaveBeenCalledTimes(1);
    release(oldRecord);
    await second;
    expect(await first).toBeInstanceOf(Error);
    expect(write).toHaveBeenCalledTimes(2);
    w.select([c.id]);
    const plan = await clip.prepare(w, c.id);
    expect(plan.branch.roots).toHaveLength(1);
    expect(plan.branch.topics[0]!.id).toBe(b.id);
    expect(plan.branch.topics.some((t) => t.id === a.id)).toBe(false);
  });
  it.each(['unknown', 'conflict', 'recoveryHold'] as const)(
    'paste preserves %s and its fixed recovery state',
    async (phase) => {
      const { w, d, c, clip, os } = await setup();
      const s = w.get()!;
      w.store.setState({ sessions: { [d.id]: { ...s, phase, error: 'retained' } } });
      w.select([c.id]);
      os.external('A\n  child');
      const plan = await clip.prepare(w, c.id);
      plan.commit(w);
      expect(w.get()!.phase).toBe(phase);
      expect(w.get()!.error).toBe('retained');
      expect(w.get()!.history).toHaveLength(1);
      expect(w.get()!.baseline).toBe(s.baseline);
    },
  );
  it('preflights total destination capacity before any mutation', async () => {
    const full = newDocument(null),
      root = full.topics[0]!;
    full.topics.push(
      ...Array.from({ length: 4999 }, (_, i) => ({
        ...structuredClone(root),
        id: `existing_${i}`,
        parentId: root.id,
        role: 'topic' as const,
        order: i,
      })),
    );
    const { w, clip, os } = await setup(full);
    w.select([full.rootId]);
    os.external('one more');
    await expect(clip.prepare(w, full.rootId)).rejects.toThrow();
    expect(w.get()!.document).toBe(full);
    expect(w.get()!.history).toHaveLength(0);
  });
});
