// @vitest-environment jsdom
import { history, redo, undo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';
import { protectInsertComposition, restoreInsertComposition } from './insertCompositionGuard';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

function setup() {
  vi.useFakeTimers();
  const panel = document.createElement('div'), insert = document.createElement('button');
  insert.dataset.markdownInsertTrigger = '';
  panel.append(insert); document.body.append(panel);
  let composing = false;
  const publish = vi.fn(), open = vi.fn();
  insert.addEventListener('click', open);
  const view = new EditorView({ parent: panel, state: EditorState.create({ doc: 'Start', extensions: history() }) });
  view.dispatch({ changes: { from: 5, insert: '!' }, selection: { anchor: 6 } });
  const guard = protectInsertComposition(view, panel, { windowsWebView: true, active: () => true,
    setComposing: value => { composing = value; }, publish: () => publish(view.state.doc.toString()),
    restore: state => restoreInsertComposition(view, state),
  });
  cleanup = () => { guard.destroy(); view.destroy(); panel.remove(); };
  const composition = (type: string, data = '') => view.contentDOM.dispatchEvent(new CompositionEvent(`composition${type}`, { data, bubbles: true }));
  const pointerClick = () => {
    for (const type of ['pointerdown', 'mousedown', 'click'])
      insert.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 }));
  };
  return { view, publish, open, guard, composition, pointerClick, composing: () => composing };
}

it('cancels a pointer gesture delivered after compositionend, without publishing or leaving a redo of preedit', () => {
  const { view, composition, pointerClick, composing, publish, open, guard } = setup();
  composition('start'); composition('update', "ni'hao");
  view.dispatch({ changes: { from: 6, insert: "ni'hao" }, selection: { anchor: 12 }, userEvent: 'input.type.compose.start' });
  composition('end', "ni'hao");
  vi.advanceTimersByTime(5);
  expect(guard.holding()).toBe(true);
  pointerClick(); vi.runOnlyPendingTimers();
  expect(composing()).toBe(false);
  expect(publish).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
  expect(view.state.doc.toString()).toBe('Start!');
  expect(view.state.selection.main.head).toBe(6);
  expect(undoDepth(view.state)).toBe(1);
  expect(redo(view)).toBe(false);
  expect(undo(view)).toBe(true);
  expect(view.state.doc.toString()).toBe('Start');
  pointerClick();
  expect(open).toHaveBeenCalledOnce();
});

it('keeps an explicitly confirmed candidate and does not consume the next independent click', () => {
  const { view, composition, pointerClick, publish, open } = setup();
  composition('start'); composition('update', '你好');
  view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', code: 'Space', isComposing: true, bubbles: true }));
  view.dispatch({ changes: { from: 6, insert: '你好' }, userEvent: 'input.type.compose.start' });
  composition('end', '你好'); vi.advanceTimersByTime(5);
  pointerClick();
  expect(publish).toHaveBeenCalledExactlyOnceWith('Start!你好');
  expect(open).toHaveBeenCalledOnce();
});
