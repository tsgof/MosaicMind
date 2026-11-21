import { EditorView } from '@codemirror/view';
import { nativeMarkdownElement } from '../markdownInputFocus';
import { withNativeTextGeometry } from '../nativeMarkdownNavigation';

const pending = new WeakMap<EditorView, () => void>();

function targetBounds(view: EditorView, position: number): { top: number; bottom: number } | null {
  const input = nativeMarkdownElement(view);
  if (!input) return view.coordsAtPos(position, 1);
  const relative = position - Number(input.dataset.sourceFrom);
  const slot = view.contentDOM.querySelector('.cm-native-live-slot')?.getBoundingClientRect();
  if (!slot?.height || !Number.isFinite(relative) || relative < 0 || relative > input.value.length) return null;
  const box = input.getBoundingClientRect();
  return withNativeTextGeometry(input, at => {
    const rect = at(relative, Math.min(relative + 1, input.value.length));
    if (!rect.height) return null;
    // The textarea is positioned independently from the block widget. Use the
    // widget's new position, not the textarea's position from the previous pass.
    const shift = slot.top - box.top + input.scrollTop;
    return { top: rect.top + shift, bottom: rect.bottom + shift };
  });
}

function revealMeasuredTarget(view: EditorView, position: number, align: boolean) {
  const target = targetBounds(view, position);
  if (!target) return false;
  const pane = view.scrollDOM, bounds = pane.getBoundingClientRect();
  if (target.bottom > bounds.top + 1 && target.top < bounds.bottom - 1) return true;
  if (align) {
    pane.scrollTop += target.top - bounds.top - 8;
    view.requestMeasure();
    view.coordsAtPos(position, 1);
  }
  return false;
}

/** A live projection can reflow after CM consumes its first scroll target (or
 * exhaust a measurement pass). Give that same jump a bounded remeasure, never
 * a second selection/edit or an ongoing scroll controller. */
export function settleLiveNavigation(view: EditorView, position: number, isCurrent: () => boolean) {
  pending.get(view)?.();
  const frameWindow = view.dom.ownerDocument.defaultView;
  if (!frameWindow) return;
  const { doc, selection } = view.state;
  const events = new AbortController();
  let frame = 0, retries = 0, visiblePasses = 0;
  const stop = () => {
    events.abort(); frameWindow.cancelAnimationFrame(frame);
    pending.delete(view);
  };
  const check = () => {
    if (!view.dom.isConnected || !view.dom.classList.contains('cm-live-markdown') || !isCurrent() || view.compositionStarted ||
      view.state.doc !== doc || !view.state.selection.eq(selection)) { stop(); return; }
    if (revealMeasuredTarget(view, position, false)) {
      if (++visiblePasses === 2) { stop(); return; }
    } else {
      if (retries >= 2) { stop(); return; }
      visiblePasses = 0;
      retries++;
      scrollLiveTarget(view, position);
      revealMeasuredTarget(view, position, true);
    }
    schedule();
  };
  // Let CodeMirror's current measure and the textarea's layout finish first.
  const schedule = () => { frame = frameWindow.requestAnimationFrame(() => { frame = frameWindow.requestAnimationFrame(check); }); };
  for (const name of ['wheel', 'pointerdown', 'keydown', 'compositionstart'])
    view.dom.addEventListener(name, stop, { capture: true, passive: true, signal: events.signal });
  pending.set(view, stop);
  // Read through CM's public geometry API to flush the selection/scroll
  // transaction before the old virtual spacer can be painted alone.
  view.coordsAtPos(position, 1);
  revealMeasuredTarget(view, position, true);
  schedule();
}

function scrollLiveTarget(view: EditorView, position: number) {
  view.dispatch({ effects: EditorView.scrollIntoView(position, { y: 'start' }), scrollIntoView: true });
}
