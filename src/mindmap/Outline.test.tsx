// @vitest-environment jsdom
import { useSyncExternalStore } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Outline } from './Outline';
import { applyCommand, children, newDocument, type MindmapDocument } from './domain';
import type { MindmapRepository } from './repository';
import { MindmapWorkspace } from './workspace';
const workspaces: MindmapWorkspace[] = [];
afterEach(() => {
  cleanup();
  workspaces.splice(0).forEach((w) => w.dispose());
  vi.useRealTimers();
});
async function setup(count = 3) {
  let d = newDocument(null);
  for (let i = 0; i < count; i++) {
    d = applyCommand(d, { type: 'add', parentId: d.rootId });
    d.topics.at(-1)!.text = `topic-${i}`;
  }
  const branch = d.topics[2]!.id;
  d = applyCommand(d, { type: 'add', parentId: branch });
  const descendant = d.topics.at(-1)!;
  descendant.text = 'descendant';
  d = applyCommand(d, { type: 'topics', ids: [branch], patch: { collapsed: true } });
  const port = {
    load: async () => ({ document: d, revision: 1, deletedAt: null, createdAt: 'now', updatedAt: 'now' }),
    view: async () => null,
  } as unknown as MindmapRepository;
  const w = new MindmapWorkspace(port);
  workspaces.push(w);
  await w.open(d.id);
  function Host() {
    const state = useSyncExternalStore(w.store.subscribe, w.store.getState);
    const session = state.activeId ? state.sessions[state.activeId] : null;
    return session ? <Outline document={session.document} workspace={w} /> : null;
  }
  const rendered = render(<Host />);
  const tree = screen.getByRole('tree');
  vi.spyOn(tree, 'getBoundingClientRect').mockReturnValue({
    top: 100,
    bottom: 366,
    left: 0,
    right: 300,
    height: 266,
    width: 300,
    x: 0,
    y: 100,
    toJSON() {},
  });
  Object.defineProperty(tree, 'clientHeight', { value: 266 });
  vi.useFakeTimers();
  const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn(), getData: () => d.id };
  const event = (element: Element | Window, type: string, y: number, x = 150) =>
    fireEvent(
      element,
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        clientX: x,
        clientY: y,
        dataTransfer: transfer,
        relatedTarget: null,
      }),
    );
  const row = (name: string) => screen.getByText(name).closest('[role="treeitem"]')!;
  const over = (index: number, fraction = 0.5) =>
    event(tree, 'dragover', 100 + index * 38 + 38 * fraction - tree.scrollTop);
  const drop = (index: number, fraction = 0.5) =>
    event(tree, 'drop', 100 + index * 38 + 38 * fraction - tree.scrollTop);
  const start = (name = 'topic-0') => event(row(name), 'dragstart', 157);
  return { w, d, tree, row, over, drop, start, event, ...rendered };
}
describe('virtual tree accessibility', () => {
  it('reports full sibling position and size and retains the active descendant during manual scroll', async () => {
    const { w, tree } = await setup(100);
    const document = w.get()!.document;
    act(() => w.select([document.rootId]));
    const root = screen.getByRole('treeitem', { name: document.topics[0]!.text });
    expect(root.getAttribute('aria-level')).toBe('1');
    expect(root.getAttribute('aria-setsize')).toBe('1');
    expect(tree.getAttribute('aria-multiselectable')).toBe('true');
    tree.scrollTop = 3300;
    fireEvent.scroll(tree);
    expect(tree.getAttribute('aria-activedescendant')).toBe(root.id);
    expect(root.isConnected).toBe(true);
    expect(screen.getAllByRole('treeitem').length).toBeLessThanOrEqual(50);
    const tail = screen.getByRole('treeitem', { name: 'topic-99' });
    expect(tail.getAttribute('aria-posinset')).toBe('100');
    expect(tail.getAttribute('aria-setsize')).toBe('100');
    expect(tail.getAttribute('aria-level')).toBe('2');
    act(() => w.select([document.rootId, document.topics[1]!.id]));
    expect(tree.getAttribute('aria-activedescendant')).toBe(root.id);
  });
});
describe('outline structural drag', () => {
  it.each([
    ['before', 0.1, 'topic-2', 1, ['topic-2', 'topic-0', 'topic-1']],
    ['after', 0.9, 'topic-0', 3, ['topic-1', 'topic-2', 'topic-0']],
  ] as const)(
    'previews %s and commits a single undoable sibling move',
    async (placement, fraction, source, index, expected) => {
      const { w, d, start, over, drop, row } = await setup();
      const before = w.get()!.document;
      start(source);
      over(index, fraction);
      expect(row(index === 1 ? 'topic-0' : 'topic-2').classList.contains(`drop-${placement}`)).toBe(true);
      expect(w.get()!.document).toBe(before);
      expect(w.get()!.history).toHaveLength(0);
      drop(index, fraction);
      expect(children(w.get()!.document, d.rootId).map((t) => t.text)).toEqual(expected);
      expect(w.get()!.version).toBe(1);
      expect(w.get()!.history).toHaveLength(1);
      act(() => w.history(false));
      expect(w.get()!.document).toEqual(before);
      act(() => w.history(true));
      expect(children(w.get()!.document, d.rootId).map((t) => t.text)).toEqual(expected);
    },
  );
  it('highlights reparenting and expands only the committed parent in the same undo', async () => {
    const { w, start, over, drop, row } = await setup();
    start();
    over(2);
    expect(row('topic-1').classList.contains('drop-child')).toBe(true);
    drop(2);
    const d = w.get()!.document,
      target = d.topics.find((t) => t.text === 'topic-1')!;
    expect(target.collapsed).toBe(false);
    expect(children(d, target.id).map((t) => t.text)).toEqual(['descendant', 'topic-0']);
    expect(w.get()!.history).toHaveLength(1);
    act(() => w.history(false));
    expect(w.get()!.document.topics.find((t) => t.id === target.id)!.collapsed).toBe(true);
  });
  it.each([0.1, 0.9])('supports cross-parent sibling insertion at fraction %s', async (fraction) => {
    const { w, start, over, drop } = await setup();
    const parent = w.get()!.document.topics.find((t) => t.text === 'topic-1')!;
    act(() => w.command({ type: 'topics', ids: [parent.id], patch: { collapsed: false } }));
    const baseline = w.get()!.history.length;
    start('topic-2');
    over(3, fraction);
    drop(3, fraction);
    expect(children(w.get()!.document, parent.id).map((t) => t.text)).toEqual(
      fraction < 0.25 ? ['topic-2', 'descendant'] : ['descendant', 'topic-2'],
    );
    expect(w.get()!.history).toHaveLength(baseline + 1);
  });
  it('temporarily reveals descendants after dwell and cancellation preserves collapse, scroll and history', async () => {
    const { w, start, over, tree } = await setup();
    const before = w.get()!.document;
    start();
    over(2);
    act(() => vi.advanceTimersByTime(640));
    expect(screen.queryByText('descendant')).toBeNull();
    act(() => vi.advanceTimersByTime(80));
    expect(screen.getByText('descendant')).toBeTruthy();
    expect(w.get()!.document).toBe(before);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('descendant')).toBeNull();
    expect(w.get()!.history).toHaveLength(0);
    expect(w.get()!.document).toBe(before);
    expect(tree.scrollTop).toBe(0);
  });
  it('can drop on a revealed descendant without persisting temporary ancestor expansion', async () => {
    const { w, start, over, drop } = await setup();
    start();
    over(2);
    act(() => vi.advanceTimersByTime(720));
    over(3);
    drop(3);
    const d = w.get()!.document,
      target = d.topics.find((t) => t.text === 'descendant')!;
    expect(children(d, target.id).map((t) => t.text)).toEqual(['topic-0']);
    expect(d.topics.find((t) => t.text === 'topic-1')!.collapsed).toBe(true);
    expect(w.get()!.history).toHaveLength(1);
  });
  it('moves only selected roots in current tree order, independent of selection and storage order', async () => {
    const { w, start, over, drop } = await setup(4);
    const topics = w.get()!.document.topics;
    const ids = ['topic-2', 'descendant', 'topic-0', 'topic-1'].map((name) => topics.find((t) => t.text === name)!.id);
    act(() => w.select(ids));
    start();
    over(4);
    drop(4);
    const d = w.get()!.document,
      parent = d.topics.find((t) => t.text === 'topic-3')!;
    expect(children(d, parent.id).map((t) => t.text)).toEqual(['topic-0', 'topic-1', 'topic-2']);
    expect(d.topics.find((t) => t.text === 'descendant')!.parentId).toBe(topics.find((t) => t.text === 'topic-1')!.id);
    expect(w.get()!.history).toHaveLength(1);
  });
  it('rejects itself, descendants, center selection and center sibling targets', async () => {
    const { w, start, over, drop } = await setup();
    const before = w.get()!.document;
    start();
    over(1);
    drop(1);
    start();
    over(0, 0.1);
    drop(0, 0.1);
    act(() => w.select([before.rootId, before.topics[1]!.id]));
    start();
    over(3);
    drop(3);
    act(() => {
      w.select([before.topics[2]!.id]);
      w.command({ type: 'topics', ids: [before.topics[2]!.id], patch: { collapsed: false } });
    });
    const baseline = w.get()!.version;
    start('topic-1');
    over(3);
    drop(3);
    expect(w.get()!.version).toBe(baseline);
  });
  it.each(['dragend', 'blur', 'dragleave', 'switch', 'unmount'] as const)(
    'cleans up on %s and rejects late drops',
    async (kind) => {
      const { w, start, over, event, tree, unmount } = await setup();
      const before = w.get()!.document;
      start();
      over(2);
      if (kind === 'switch') act(() => w.store.setState({ activeId: null }));
      else if (kind === 'unmount') unmount();
      else event(window, kind, -1, -1);
      event(tree, 'drop', 195);
      act(() => vi.advanceTimersByTime(1000));
      const s = w.get(before.id)!;
      expect(s.document).toBe(before);
      expect(s.history).toHaveLength(0);
    },
  );
  it('does not start a structural drag while a real candidate or text edit owns input', async () => {
    const { w, start, over, drop } = await setup();
    act(() => w.composition(true));
    start();
    over(2);
    drop(2);
    expect(w.get()!.history).toHaveLength(0);
    act(() => {
      w.composition(false);
      w.beginEdit(w.get()!.document.topics[1]!.id);
    });
    start();
    over(2);
    drop(2);
    expect(w.get()!.edit).not.toBeNull();
    expect(w.get()!.history).toHaveLength(0);
  });
  it('stops autoscroll outside the outline and can resume on re-entry', async () => {
    const { w, start, event, tree, over, drop } = await setup(100);
    start();
    event(tree, 'dragover', 364);
    act(() => vi.advanceTimersByTime(200));
    const scroll = tree.scrollTop;
    event(tree, 'dragleave', 370);
    act(() => vi.advanceTimersByTime(200));
    expect(tree.scrollTop).toBe(scroll);
    over(6);
    drop(6);
    expect(w.get()!.history).toHaveLength(1);
  });
  it('scrolls a keyboard-selected offscreen row into the virtual DOM without revision', async () => {
    const { w, tree } = await setup(100);
    const before = w.get()!.document,
      target = before.topics.find((t) => t.text === 'topic-99')!;
    act(() => w.select([target.id]));
    expect(tree.scrollTop).toBeGreaterThan(3000);
    expect(screen.getByText('topic-99')).toBeTruthy();
    expect(tree.getAttribute('aria-activedescendant')).toBe(`map-outline-${target.id}`);
    expect(w.get()!.document).toBe(before);
    expect(w.get()!.version).toBe(0);
  });
  it('autoscrolls toward the upper edge and preserves tree focus on cancel', async () => {
    const { w, start, event, tree } = await setup(100);
    tree.focus();
    start();
    tree.scrollTop = 1000;
    fireEvent.scroll(tree);
    event(tree, 'dragover', 102);
    act(() => vi.advanceTimersByTime(400));
    expect(tree.scrollTop).toBeLessThan(900);
    const scroll = tree.scrollTop;
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => vi.advanceTimersByTime(400));
    expect(tree.scrollTop).toBe(scroll);
    expect(document.activeElement).toBe(tree);
    expect(w.get()!.history).toHaveLength(0);
  });
  it('autoscrolls through virtual rows and resolves the drop against the final scroll offset', async () => {
    const { w, start, event, tree } = await setup(100);
    start();
    event(tree, 'dragover', 364);
    act(() => vi.advanceTimersByTime(4400));
    expect(tree.scrollTop).toBeGreaterThan(1800);
    expect(screen.getByText('topic-0')).toBeTruthy();
    expect(screen.getAllByRole('treeitem').length).toBeLessThanOrEqual(49);
    const offset = tree.scrollTop + 264;
    const targetRow = Math.floor(offset / 38);
    const fraction = (offset % 38) / 38;
    const targetName = `topic-${targetRow - 1}`;
    const target = w.get()!.document.topics.find((t) => t.text === targetName)!;
    event(tree, 'drop', 364);
    const d: MindmapDocument = w.get()!.document,
      moved = d.topics.find((t) => t.text === 'topic-0')!;
    expect(moved.parentId).toBe(fraction >= 0.25 && fraction <= 0.75 ? target.id : d.rootId);
    if (moved.parentId === d.rootId) {
      const siblings = children(d, d.rootId);
      expect(siblings.findIndex((t) => t.id === moved.id) - siblings.findIndex((t) => t.id === target.id)).toBe(
        fraction < 0.25 ? -1 : 1,
      );
    }
    expect(w.get()!.history).toHaveLength(1);
    const scroll = tree.scrollTop;
    act(() => vi.advanceTimersByTime(500));
    expect(tree.scrollTop).toBe(scroll);
  });
});
