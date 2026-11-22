import { visiblePreviewDetailTarget } from './previewDetailTarget';
import type { EditorView } from '@codemirror/view';
import type { MarkdownParseResult } from '../services/markdownPipeline';
import { ScrollSyncGuard, validMapping, type SourceBlock } from './markdownDerived';
import { fullNativeMarkdownElement } from './markdownInputFocus';
import { typewriterRelayoutPending } from './markdownTypewriterScroll';

export function blockPosition(view: EditorView, block: SourceBlock): number | null {
  if (block.line < 1 || block.line > view.state.doc.lines) return null;
  const line = view.state.doc.line(block.line);
  return Math.min(line.to, line.from + block.column - 1);
}
export function previewBlock(pane: HTMLElement, block: SourceBlock) {
  // Numeric locations generated from the current AST, never user-supplied IDs or selectors.
  return previewLocations(pane).get(block.start);
}
export function previewLocations(pane: HTMLElement) {
  const locations = new Map<number, HTMLElement>();
  for (const node of pane.querySelectorAll<HTMLElement>('[data-source-start]')) {
    const offset = Number(node.dataset.sourceStart);
    if (!locations.has(offset) && ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'DIV', 'NAV', 'HR', 'CODE', 'SUMMARY'].includes(node.tagName)) locations.set(offset, node);
  }
  return locations;
}
export function connectMarkdownScroll(view: EditorView, pane: HTMLElement, current: () => {
  result: MarkdownParseResult | null; noteId: string; version: number; enabled: boolean;
}) {
  const guard = new ScrollSyncGuard();
  let frame = 0;
  const sourceHost = view.dom.closest<HTMLElement>('.markdown-source');
  const mapping = () => {
    const context = current();
    return context.enabled && !typewriterRelayoutPending(sourceHost) && validMapping(context.result, context.noteId, context.version) && view.dom.clientWidth > 0 && pane.clientWidth > 0 && !pane.querySelector('[role="alert"]') ? context.result?.analysis.derived?.blocks : undefined;
  };
  const onScroll = (side: 'source' | 'preview') => {
    const blocks = mapping();
    if (!blocks?.length || !guard.accept(side, performance.now())) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (mapping() !== blocks) return;
      const native = fullNativeMarkdownElement(view);
      const typewriter = sourceHost?.hasAttribute('data-markdown-typewriter') ? sourceHost : null;
      if (native) {
        if (typewriter) {
          const before = parseFloat(typewriter.style.getPropertyValue('--typewriter-before')) || 0;
          const after = parseFloat(typewriter.style.getPropertyValue('--typewriter-after')) || 0;
          const sourceExtent = Math.max(0, native.scrollHeight - native.clientHeight - before - after);
          const previewExtent = Math.max(0, pane.scrollHeight - pane.clientHeight);
          guard.program(side === 'source' ? 'preview' : 'source', performance.now());
          if (side === 'source') pane.scrollTop = Math.max(0, Math.min(1, (native.scrollTop - before) / Math.max(1, sourceExtent))) * previewExtent;
          else native.scrollTop = before + pane.scrollTop / Math.max(1, previewExtent) * sourceExtent;
          return;
        }
        const source = side === 'source' ? native : pane, target = side === 'source' ? pane : native;
        guard.program(side === 'source' ? 'preview' : 'source', performance.now());
        target.scrollTop = source.scrollTop / Math.max(1, source.scrollHeight - source.clientHeight) * Math.max(0, target.scrollHeight - target.clientHeight);
        return;
      }
      if (side === 'source') {
        const top = view.scrollDOM.getBoundingClientRect().top;
        const position = view.lineBlockAtHeight(typewriter ? top - view.documentTop : view.scrollDOM.scrollTop).from;
        let block = blocks[0]!;
        for (const candidate of blocks) {
          const offset = blockPosition(view, candidate);
          if (offset !== null && offset <= position) block = candidate; else break;
        }
        const target = visiblePreviewDetailTarget(previewBlock(pane, block)), offset = blockPosition(view, block);
        if (!target || offset === null) return;
        const coords = view.coordsAtPos(offset);
        const within = coords ? Math.max(0, top - coords.top) : 0;
        guard.program('preview', performance.now());
        pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - Math.min(within, target.offsetHeight);
      } else {
        const top = pane.getBoundingClientRect().top;
        const byOffset = new Map<number, HTMLElement>();
        for (const node of pane.querySelectorAll<HTMLElement>('[data-source-start]')) {
          const start = Number(node.dataset.sourceStart);
          if (!byOffset.has(start)) byOffset.set(start, node);
        }
        let block = blocks[0]!, element: HTMLElement | undefined;
        for (const candidate of blocks) {
          const node = byOffset.get(candidate.start);
          if (visiblePreviewDetailTarget(node) !== node) continue;
          if (node && node.getBoundingClientRect().top <= top + 12) { block = candidate; element = node; }
          else if (node) break;
        }
        const offset = blockPosition(view, block);
        if (offset === null) return;
        const within = element ? Math.max(0, top - element.getBoundingClientRect().top) : 0;
        guard.program('source', performance.now());
        const line = view.lineBlockAt(offset);
        const origin = typewriter ? view.documentTop - view.scrollDOM.getBoundingClientRect().top + view.scrollDOM.scrollTop : 0;
        view.scrollDOM.scrollTop = origin + line.top + Math.min(within, line.height);
      }
    });
  };
  const source = (event: Event) => { if (event.target === (fullNativeMarkdownElement(view) ?? view.scrollDOM)) onScroll('source'); }, preview = () => onScroll('preview');
  const userSource = () => guard.user('source'), userPreview = () => guard.user('preview');
  view.dom.addEventListener('scroll', source, true); pane.addEventListener('scroll', preview);
  for (const event of ['wheel', 'pointerdown', 'keydown']) { view.dom.addEventListener(event, userSource); pane.addEventListener(event, userPreview); }
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { guard.reset(); cancelAnimationFrame(frame); });
  resize?.observe(pane); resize?.observe(view.dom);
  return () => {
    cancelAnimationFrame(frame); resize?.disconnect();
    view.dom.removeEventListener('scroll', source, true); pane.removeEventListener('scroll', preview);
    for (const event of ['wheel', 'pointerdown', 'keydown']) { view.dom.removeEventListener(event, userSource); pane.removeEventListener(event, userPreview); }
  };
}
