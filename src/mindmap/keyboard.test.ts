// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { protectedKey, textTarget } from './keyboard';
describe('mindmap input priority guards', () => {
  it.each([{ defaultPrevented: true }, { repeat: true }, { isComposing: true }, { keyCode: 229 }])(
    'does not dispatch protected event %j',
    (overrides) => {
      expect(protectedKey({ defaultPrevented: false, repeat: false, keyCode: 13, ...overrides }, false)).toBe(true);
    },
  );
  it('protects native composition independently of key payload', () => {
    expect(protectedKey({ defaultPrevented: false, repeat: false, keyCode: 13 }, true)).toBe(true);
    expect(protectedKey({ defaultPrevented: false, repeat: false, keyCode: 13 }, false)).toBe(false);
  });
  it('reserves text, select and editable controls for local text history', () => {
    for (const tag of ['input', 'textarea', 'select']) expect(textTarget(document.createElement(tag))).toBe(true);
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.setAttribute('contenteditable', 'true');
    expect(textTarget(div)).toBe(true);
    expect(textTarget(document.createElement('button'))).toBe(false);
  });
});
import { applyCommand, children, newDocument } from './domain';
import { canvasNavigation, outlineNavigation, revealViewport, structureMove, shortcutTarget } from './keyboard';
import type { Position } from './layout';
function fixture() {
  const d = newDocument(null);
  d.rootId = 'root';
  d.topics[0]!.id = 'root';
  const add = (id: string, parentId: string | null, order: number) =>
    d.topics.push({
      ...structuredClone(d.topics[0]!),
      id,
      parentId,
      order,
      role: parentId ? 'topic' : 'free',
      text: id,
    });
  add('r1', 'root', 0);
  add('l1', 'root', 1);
  add('r2', 'root', 2);
  add('l2', 'root', 3);
  add('rc', 'r1', 0);
  add('lc', 'l1', 0);
  add('free', null, 1);
  add('free2', null, 2);
  const pos = (id: string, x: number, y: number, side: Position['side'] = 'right'): Position => ({
    id,
    x,
    y,
    side,
    width: 100,
    height: 40,
    descendants: 0,
  });
  const positions = [
    pos('root', 0, 0),
    pos('r1', 200, -100),
    pos('r2', 200, 100),
    pos('l1', -200, -100, 'left'),
    pos('l2', -200, 100, 'left'),
    pos('rc', 400, -100),
    pos('lc', -400, -100, 'left'),
    pos('free', 0, 300),
    pos('free2', 0, 500),
  ];
  return { d, positions };
}
describe('separate spatial and tree navigation', () => {
  it.each([
    ['root', 'ArrowLeft', 'l1'],
    ['root', 'ArrowRight', 'r1'],
    ['l1', 'ArrowLeft', 'lc'],
    ['l1', 'ArrowRight', 'root'],
    ['r1', 'ArrowLeft', 'root'],
    ['r1', 'ArrowRight', 'rc'],
    ['r1', 'ArrowDown', 'r2'],
    ['l1', 'ArrowDown', 'l2'],
    ['l2', 'ArrowUp', 'l1'],
    ['root', 'ArrowDown', 'root'],
    ['free', 'ArrowUp', 'free'],
    ['free', 'ArrowDown', 'free2'],
  ] as const)('%s %s reaches %s', (id, key, expected) => {
    const { d, positions } = fixture();
    expect(canvasNavigation(d, [id], key, positions)?.id).toBe(expected);
  });
  it('uses actual x coordinates even for locked/repositioned branches', () => {
    const { d, positions } = fixture();
    positions.find((p) => p.id === 'lc')!.x = 100;
    expect(canvasNavigation(d, ['l1'], 'ArrowLeft', positions)?.id).toBe('l1');
    expect(canvasNavigation(d, ['l1'], 'ArrowRight', positions)?.id).toBe('lc');
  });
  it('does not enter hidden descendants; unselected and multi-select navigation is deterministic', () => {
    const { d, positions } = fixture();
    const visible = positions.filter((p) => p.id !== 'rc');
    expect(canvasNavigation(d, ['r1'], 'ArrowRight', visible)?.id).toBe('r1');
    expect(canvasNavigation(d, [], 'ArrowLeft', positions)?.id).toBe('root');
    expect(canvasNavigation(d, ['l1', 'r1'], 'ArrowDown', positions)?.id).toBe('r2');
    expect(canvasNavigation(d, [], 'ArrowRight', [])?.id).toBeUndefined();
  });
  it('follows standard outline order and fold-first semantics independently of branch side', () => {
    const { d } = fixture();
    const original = structuredClone(d);
    expect(outlineNavigation(d, ['l1'], 'ArrowLeft')).toEqual({ id: 'l1', fold: { id: 'l1', collapsed: true } });
    expect(outlineNavigation(d, ['l1'], 'ArrowLeft', { l1: true })).toEqual({ id: 'root' });
    expect(outlineNavigation(d, ['l1'], 'ArrowRight', { l1: true })).toEqual({
      id: 'l1',
      fold: { id: 'l1', collapsed: false },
    });
    expect(outlineNavigation(d, ['l1'], 'ArrowRight')).toEqual({ id: 'lc' });
    expect(outlineNavigation(d, ['l1'], 'ArrowDown', { l1: true })).toEqual({ id: 'r2' });
    expect(outlineNavigation(d, ['rc'], 'ArrowUp')).toEqual({ id: 'r1' });
    expect(outlineNavigation(d, [], 'ArrowDown')).toEqual({ id: 'root' });
    expect(outlineNavigation(d, ['r1', 'l1'], 'End')).toEqual({ id: 'free2' });
    expect(outlineNavigation(d, ['free2'], 'Home')).toEqual({ id: 'root' });
    expect(d).toEqual(original);
  });
  it('pans minimally with unchanged zoom, and leaves visible nodes alone', () => {
    const { positions } = fixture(),
      view = { x: 50, y: 40, zoom: 1.5 };
    expect(revealViewport(view, positions[0]!, 800, 600)).toEqual(view);
    const next = revealViewport(view, positions[6]!, 800, 600);
    expect(next).toEqual({ x: 620, y: 170, zoom: 1.5 });
  });
});
describe('structure keyboard commands', () => {
  it.each(['moveUp', 'moveDown', 'levelUp', 'levelDown'] as const)(
    'uses one existing move command for %s',
    (action) => {
      const { d } = fixture();
      const ids = action === 'levelUp' ? ['rc'] : ['l1'];
      const command = structureMove(d, ids, action);
      expect(command?.type).toBe('move');
      const next = applyCommand(d, command!);
      if (action === 'moveUp') expect(children(next, 'root').map((t) => t.id)).toEqual(['l1', 'r1', 'r2', 'l2']);
      if (action === 'moveDown') expect(children(next, 'root').map((t) => t.id)).toEqual(['r1', 'r2', 'l1', 'l2']);
      if (action === 'levelUp') expect(children(next, 'root').map((t) => t.id)).toEqual(['r1', 'rc', 'l1', 'r2', 'l2']);
      if (action === 'levelDown') expect(children(next, 'r1').map((t) => t.id)).toEqual(['rc', 'l1']);
    },
  );
  it('keeps the left branch side when promoting its child to a first-level topic', () => {
    const { d } = fixture();
    const command = structureMove(d, ['lc'], 'levelUp')!;
    expect(command.side).toBe('left');
    expect(applyCommand(d, command).topics.find((t) => t.id === 'lc')!.side).toBe('left');
  });
  it('moves contiguous top branches together, rejecting roots, mixed parents and disjoint siblings', () => {
    const { d } = fixture();
    expect(structureMove(d, ['r2', 'l1', 'lc'], 'moveUp')?.ids).toEqual(['l1', 'r2']);
    for (const ids of [['root'], ['l1', 'r1', 'root'], ['r1', 'rc', 'l2'], ['r1', 'l2'], ['lc', 'rc'], []])
      expect(structureMove(d, ids, 'levelDown')).toBeNull();
    expect(structureMove(d, ['l1'], 'levelUp')).toBeNull();
  });
  it('guards interactive descendants, menu/dialog scopes and editable variants', () => {
    const surface = document.createElement('div');
    surface.dataset.mapKeys = '';
    for (const html of [
      '<input>',
      '<textarea></textarea>',
      '<select></select>',
      '<button><span>x</span></button>',
      '<a href="#">x</a>',
      '<div role="menu"><span>x</span></div>',
      '<div role="dialog"><span>x</span></div>',
      '<div contenteditable="plaintext-only"><span>x</span></div>',
    ]) {
      surface.innerHTML = html;
      expect(shortcutTarget(surface.querySelector('span') ?? surface.firstElementChild)).toBe(false);
    }
    expect(shortcutTarget(surface)).toBe(true);
    expect(shortcutTarget(document.createElement('div'))).toBe(false);
  });
});
