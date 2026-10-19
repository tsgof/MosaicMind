// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { blockPosition, connectMarkdownScroll } from './markdownScroll';

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); });
function fixture() {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  const doc = '# one\r\n\r\nparagraph\n\n```\ncode\n```\n';
  const result = { noteId: 'one', localVersion: 2, analysis: analyzeMarkdown(doc) };
  const pane = document.createElement('div'), source = document.createElement('div');
  document.body.append(source, pane);
  Object.defineProperty(source, 'clientWidth', { configurable: true, value: 300 }); Object.defineProperty(pane, 'clientWidth', { configurable: true, value: 300 });
  for (const block of result.analysis.derived!.blocks) {
    const node = document.createElement('p'); node.dataset.sourceStart = String(block.start);
    node.getBoundingClientRect = () => new DOMRect(0, block.line * 100, 300, 60); pane.append(node);
  }
  const state = EditorState.create({ doc }), selection = state.selection;
  const dispatch = vi.fn();
  const view = { dom: source, scrollDOM: source, state, dispatch, lineBlockAtHeight: () => ({ from: state.doc.line(3).from }),
    lineBlockAt: (pos: number) => ({ top: pos * 10, height: 30 }), coordsAtPos: () => new DOMRect(0, 0, 0, 20) } as unknown as EditorView;
  const context = { result, noteId: 'one', version: 2, enabled: true };
  const stop = connectMarkdownScroll(view, pane, () => context);
  return { source, pane, view, context, stop, selection, dispatch };
}
describe('scroll synchronization across real DOM events', () => {
  it('maps CRLF AST line/columns to CodeMirror logical offsets and never changes selection', () => {
    const f = fixture(); const block = f.context.result.analysis.derived!.blocks[1]!;
    expect(blockPosition(f.view, block)).toBe(f.view.state.doc.line(3).from);
    f.source.dispatchEvent(new Event('scroll')); expect(f.pane.scrollTop).toBeGreaterThan(0);
    const before = f.source.scrollTop; f.pane.dispatchEvent(new Event('scroll')); expect(f.source.scrollTop).toBe(before);
    expect(f.dispatch).not.toHaveBeenCalled(); expect(f.view.state.selection).toBe(f.selection); f.stop();
  });
  it.each(['disabled', 'stale', 'document', 'failed', 'narrow'] as const)('stops for %s mapping and safely leaves editing untouched', condition => {
    const f = fixture();
    if (condition === 'disabled') f.context.enabled = false;
    if (condition === 'stale') f.context.version++;
    if (condition === 'document') f.context.noteId = 'two';
    if (condition === 'failed') { const alert = document.createElement('p'); alert.setAttribute('role', 'alert'); f.pane.append(alert); }
    if (condition === 'narrow') Object.defineProperty(f.pane, 'clientWidth', { value: 0 });
    f.source.dispatchEvent(new Event('scroll')); expect(f.pane.scrollTop).toBe(0); expect(f.dispatch).not.toHaveBeenCalled(); f.stop();
  });
  it('accepts opposite-side user input and disposes every scroll listener', () => {
    const f = fixture(); f.source.dispatchEvent(new Event('scroll'));
    f.pane.dispatchEvent(new Event('wheel')); f.pane.dispatchEvent(new Event('scroll'));
    // The DOM has no real viewport here; verify that the sync did not dispatch a selection.
    expect(f.dispatch).not.toHaveBeenCalled(); f.stop(); f.pane.scrollTop = 0;
    f.source.dispatchEvent(new Event('scroll')); expect(f.pane.scrollTop).toBe(0);
  });
  it('synchronizes the compatible textarea in both directions and removes its delegated listener', () => {
    const f = fixture(), input = document.createElement('textarea'); input.className = 'markdown-native-input'; f.source.append(input);
    Object.defineProperty(input, 'scrollHeight', { value: 400 }); Object.defineProperty(input, 'clientHeight', { value: 100 });
    Object.defineProperty(f.pane, 'scrollHeight', { value: 600 }); Object.defineProperty(f.pane, 'clientHeight', { value: 100 });
    input.scrollTop = 150; input.dispatchEvent(new Event('scroll')); expect(f.pane.scrollTop).toBe(250);
    f.pane.dispatchEvent(new Event('wheel')); f.pane.scrollTop = 500; f.pane.dispatchEvent(new Event('scroll')); expect(input.scrollTop).toBe(300);
    expect(f.dispatch).not.toHaveBeenCalled(); f.stop(); f.pane.scrollTop = 0;
    input.dispatchEvent(new Event('scroll')); expect(f.pane.scrollTop).toBe(0);
  });
});
