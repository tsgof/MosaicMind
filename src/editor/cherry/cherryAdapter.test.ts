// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import CherryEditor from '@mosaicmind/cherry-editor';
import { cherryInsertNewlineContinueMarkup } from '@mosaicmind/cherry-editor/markdown-enter';
import { EditorSelection, EditorState } from '@codemirror/state';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { createCherryAdapter } from './cherryAdapter';
import { DocumentSession } from '../documentSession';
import { markdownContent } from '../../domain/noteContent';
import type { Note } from '../../domain/notes';

beforeAll(() => {
  const rect = new DOMRect(0, 0, 100, 20);
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ 0: rect, length: 1, item: () => rect }) });
});
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.restoreAllMocks(); });
function harness(source: string) {
  const session = new DocumentSession({ id: crypto.randomUUID(), title: '', content: markdownContent(source), revision: 1, createdAt: '', updatedAt: '', deletedAt: null, plainText: source, excerpt: '' } satisfies Note);
  const parent = document.createElement('div'); document.body.append(parent);
  let active: DocumentSession | null = session, editable = true, composing = false;
  const failed = vi.fn();
  const adapter = createCherryAdapter({ parent, session, current: () => active, editable: () => editable, composing: () => composing,
    changed: draft => session.apply(draft), failed, extensions: [markdown({ addKeymap: false }), EditorState.allowMultipleSelections.of(true)] });
  cleanups.push(() => { adapter.destroy(); parent.remove(); });
  return { adapter, session, failed, view: adapter.view, editable(value: boolean) { editable = value; }, composing(value: boolean) { composing = value; session.composing = value; }, detach() { active = null; } };
}

describe('real Cherry standalone editor integration', () => {
  it('uses Cherry initialization/disposal and preserves exact source with one transaction per resource/patch', () => {
    const init = vi.spyOn(CherryEditor.prototype, 'initHost'), destroy = vi.spyOn(CherryEditor.prototype, 'destroy');
    const original = '\ufeff# A🧩\r\né  \r\n```unknown\r\nraw\r\n```';
    const h = harness(original); expect(init).toHaveBeenCalledOnce();
    expect(h.session.localVersion).toBe(0); expect(h.adapter.source()).toBe(original);
    h.view.dispatch({ selection: { anchor: 3 } });
    const id = crypto.randomUUID();
    expect(h.adapter.insertResources([{ id, noteId: h.session.noteId, assetId: crypto.randomUUID(), name: '图 [1].png', image: true }])).toBe(true);
    expect(undoDepth(h.view.state)).toBe(1);
    const inserted = h.adapter.source();
    undo(h.view); expect(h.adapter.source()).toBe(original);
    redo(h.view); expect(h.adapter.source()).toBe(inserted);
    expect(h.adapter.patch([{ from: 2, to: 3, expected: ' ', insert: '标题\r\n' }])).toBe(true);
    expect(undoDepth(h.view.state)).toBe(2);
    undo(h.view); expect(h.adapter.source()).toBe(inserted);
    h.adapter.destroy(); h.adapter.destroy(); expect(destroy).toHaveBeenCalledOnce();
  });

  it('completes a fence with one undo and a caret inside, preserving existing mixed line endings', () => {
    const original = '标题\r\n```js\n下一行\r\n尾';
    const { adapter, view, session } = harness(original);
    view.dispatch({ selection: { anchor: 8 } });
    const patch = [{ from: 4, to: 9, expected: '```js', insert: '```js\r\n\r\n```\r\n' }];
    expect(adapter.patch(patch, { caretFromInsertion: 200 })).toBe(false);
    expect(session.localVersion).toBe(0);
    expect(adapter.patch(patch, { caretFromInsertion: 6 })).toBe(true);
    expect(adapter.source()).toBe('标题\r\n```js\r\n\r\n```\r\n\n下一行\r\n尾');
    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('');
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(3);
    expect(undoDepth(view.state)).toBe(1);
    undo(view);
    expect(adapter.source()).toBe(original);
    expect(view.state.selection.main.head).toBe(8);
  });

  it('blocks stale, readonly, composing, modal and cross-document resource writers without changing history', () => {
    const h = harness('A\r\nB');
    const patch = [{ from: 0, to: 1, expected: 'A', insert: 'X' }];
    h.composing(true); expect(h.adapter.patch(patch)).toBe(false); h.composing(false);
    h.editable(false); expect(h.adapter.patch(patch)).toBe(false);
    h.view.dispatch({ changes: { from: 0, to: 1, insert: 'denied' } }); expect(h.adapter.source()).toBe('A\r\nB');
    h.editable(true);
    const dialog = document.createElement('dialog'); dialog.setAttribute('open', ''); document.body.append(dialog);
    expect(h.adapter.patch(patch)).toBe(false); dialog.remove();
    expect(h.adapter.insertResources([{ id: crypto.randomUUID(), noteId: crypto.randomUUID(), assetId: crypto.randomUUID(), name: 'other', image: false }])).toBe(false);
    expect(() => h.adapter.patch([{ from: 2, to: 3, expected: '\n', insert: 'X' }])).toThrow('invalid_patch');
    expect(h.adapter.patch([{ from: 0, to: 1, expected: 'A', insert: 'X\n' }])).toBe(false);
    h.detach(); expect(h.adapter.patch(patch)).toBe(false);
    expect(h.adapter.source()).toBe('A\r\nB'); expect(undoDepth(h.view.state)).toBe(0); expect(h.session.localVersion).toBe(0);
  });

  it('runs Cherry ordered-list continuation as one shared undo transaction with multiple cursors', () => {
    const original = '1. first\n2. second';
    const h = harness(original);
    h.view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(8), EditorSelection.cursor(original.length)]) });
    expect(cherryInsertNewlineContinueMarkup(h.view)).toBe(true);
    expect(h.view.state.selection.ranges).toHaveLength(2);
    expect(undoDepth(h.view.state)).toBe(1);
    expect(h.adapter.source()).toContain('3. second');
    undo(h.view); expect(h.adapter.source()).toBe(original);
  });

  it('allows explicit resource confirmation while blocking external patches and unrelated modals', () => {
    const h = harness('original');
    const resource = { id: crypto.randomUUID(), noteId: h.session.noteId, assetId: crypto.randomUUID(), name: 'attached.txt', image: false };
    const dialog = document.createElement('dialog'); dialog.className = 'resource-dialog'; dialog.setAttribute('open', ''); document.body.append(dialog);
    try {
      expect(h.adapter.patch([{ from: 0, to: 8, expected: 'original', insert: 'external' }])).toBe(false);
      expect(h.adapter.insertResources([resource])).toBe(true);
      expect(undoDepth(h.view.state)).toBe(1);
      const other = document.createElement('dialog'); other.setAttribute('open', ''); document.body.append(other);
      try { expect(h.adapter.insertResources([resource])).toBe(false); }
      finally { other.remove(); }
      undo(h.view); expect(h.adapter.source()).toBe('original');
    } finally { dialog.remove(); }
  });
});
