import { visiblePreviewDetailTarget } from '../previewDetailTarget';
import { EditorView } from '@codemirror/view';
import { nativeMarkdownElement } from '../nativeMarkdownInput';
import { nativeViewportPosition, withNativeTextGeometry } from '../nativeMarkdownNavigation';
import { blockPosition, previewLocations } from '../markdownScroll';
import type { SourceBlock } from '../markdownDerived';

export interface EditorModeAnchor { position: number; inset: number; left: number }

/** Capture the top visible source character, not the caret or a percentage of the document. */
export function captureEditorModeScroll(view: EditorView, live: boolean): EditorModeAnchor {
  const input = nativeMarkdownElement(view), scroller = view.scrollDOM;
  live ||= view.dom.classList.contains('cm-native-live');
  const top = scroller.getBoundingClientRect().top;
  if (input && (!live || (input.getBoundingClientRect().top <= top + 1 && input.getBoundingClientRect().bottom > top + 1))) {
    const anchor = nativeViewportPosition(input, live ? top : undefined);
    return { position: Math.min(view.state.doc.length, Number(input.dataset.sourceFrom) + anchor.position),
      inset: anchor.inset, left: live ? scroller.scrollLeft : input.scrollLeft };
  }
  const block = view.lineBlockAtHeight(top - view.documentTop);
  const position = view.posAtCoords({ x: view.contentDOM.getBoundingClientRect().left + 6, y: top + 1 }, false) ?? block.from;
  const bounds = view.coordsAtPos(position, 1);
  return { position, inset: top - (bounds?.top ?? view.documentTop + block.top), left: scroller.scrollLeft };
}

/** Use CM's scroll target to materialize a virtual region before reading its geometry. */
export function restoreEditorModeScroll(view: EditorView, live: boolean, anchor: EditorModeAnchor) {
  const { position, inset, left } = anchor;
  const input = nativeMarkdownElement(view), scroller = view.scrollDOM;
  if (input && !live && !view.dom.classList.contains('cm-native-live')) {
    if (!input.clientWidth) return;
    const top = withNativeTextGeometry(input, at => at(position, position + 1).top);
    input.scrollTop += top - input.getBoundingClientRect().top - input.clientTop + inset;
    input.scrollLeft = left;
    return;
  }
  if (!scroller.clientHeight) return;
  view.dispatch({ effects: EditorView.scrollIntoView(position, { y: 'start', yMargin: 0 }) });
  const bounds = view.coordsAtPos(position, 1);
  const slot = input && view.contentDOM.querySelector('.cm-native-live-slot')?.getBoundingClientRect();
  let top = bounds?.top;
  // A position inside the compatible active block is represented by a single CM widget.
  if (input && slot?.height && input.clientWidth && input.style.width) {
    const relative = position - Number(input.dataset.sourceFrom);
    if (relative >= 0 && relative <= input.value.length) top = withNativeTextGeometry(input, at =>
      slot.top + at(relative, relative + 1).top - input.getBoundingClientRect().top + input.scrollTop);
  }
  if (top !== undefined) scroller.scrollTop += top - scroller.getBoundingClientRect().top + inset;
  scroller.scrollLeft = left;
  view.requestMeasure();
}

export function capturePreviewModeScroll(view: EditorView, pane: HTMLElement, blocks: readonly SourceBlock[]): EditorModeAnchor {
  if (pane.scrollTop === 0) return { position: 0, inset: 0, left: 0 };
  const top = pane.getBoundingClientRect().top, locations = previewLocations(pane);
  let position = 0;
  for (const block of blocks) {
    const element = locations.get(block.start);
    if (!element || visiblePreviewDetailTarget(element) !== element) continue;
    const start = blockPosition(view, block), rect = element.getBoundingClientRect();
    if (start === null || rect.top > top + 1) break;
    const ratio = Math.max(0, Math.min(1, (top - rect.top) / Math.max(1, rect.height)));
    position = Math.min(view.state.doc.length, start + Math.floor((block.end - block.start) * ratio));
  }
  return { position, inset: 0, left: 0 };
}

function alignPreviewModeScroll(view: EditorView, pane: HTMLElement, blocks: readonly SourceBlock[], anchor: EditorModeAnchor) {
  if (anchor.position === 0) { pane.scrollTop = 0; return; }
  const locations = previewLocations(pane);
  let target: { block: SourceBlock; position: number; element: HTMLElement } | undefined;
  for (const block of blocks) {
    const position = blockPosition(view, block), element = visiblePreviewDetailTarget(locations.get(block.start));
    if (position === null || position > anchor.position) break;
    if (element) target = { block, position, element };
  }
  if (!target) { pane.scrollTop = 0; return; }
  const rect = target.element.getBoundingClientRect();
  const ratio = target.block.type === 'heading' ? 0 : Math.min(1, (anchor.position - target.position) / Math.max(1, target.block.end - target.block.start));
  pane.scrollTop += rect.top - pane.getBoundingClientRect().top + ratio * rect.height;
}

export function restorePreviewModeScroll(view: EditorView, pane: HTMLElement, blocks: readonly SourceBlock[], anchor: EditorModeAnchor) {
  const align = () => alignPreviewModeScroll(view, pane, blocks, anchor);
  align();
  const appliedTop = pane.scrollTop;
  // Highlighting, rendered children and the new column width can change the
  // block geometry just after the layout commit. Reconcile once; never fight
  // the reader's next gesture or a subsequent mode switch.
  const events = new AbortController();
  const stop = () => { cancelAnimationFrame(frame); events.abort(); };
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      stop();
      if (pane.isConnected && pane.clientHeight && Math.abs(pane.scrollTop - appliedTop) < 1) align();
    });
  });
  for (const type of ['wheel', 'pointerdown', 'keydown'])
    pane.parentElement?.addEventListener(type, stop, { capture: true, passive: true, signal: events.signal });
  return stop;
}
