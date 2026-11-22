type DragCallbacks = {
  begin(): boolean;
  click(): void;
  update(event: PointerEvent): void;
  drop(event: PointerEvent): void;
  cancel(focus: boolean): void;
};

/** A simple click still opens the menu; only a mouse crossing the threshold may reorder. */
export function installParagraphDrag(layer: HTMLElement, signal: AbortSignal, callbacks: DragCallbacks) {
  const document = layer.ownerDocument, win = document.defaultView!;
  let drag: { pointerId: number; x: number; y: number; moved: boolean; handle: HTMLElement } | null = null;
  let frame = 0;
  const stop = () => {
    const previous = drag;
    drag = null;
    if (frame) { win.cancelAnimationFrame(frame); frame = 0; }
    if (previous?.handle.hasPointerCapture(previous.pointerId)) previous.handle.releasePointerCapture(previous.pointerId);
  };
  layer.addEventListener('pointerdown', event => {
    if (drag || event.pointerType !== 'mouse' || event.button !== 0) return;
    const handle = event.target instanceof Element ? event.target.closest<HTMLElement>('.markdown-paragraph-handle') : null;
    if (!handle || !callbacks.begin()) return;
    handle.setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false, handle };
  }, { signal });
  // WebView2 can acknowledge setPointerCapture without routing subsequent
  // pointer events to the handle. Track this pointer in the document too.
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!(event.buttons & 1)) { callbacks.cancel(false); return; }
    drag.moved ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 5;
    if (!drag.moved) return;
    if (frame) win.cancelAnimationFrame(frame);
    frame = win.requestAnimationFrame(() => { frame = 0; if (drag) callbacks.update(event); });
  }, { capture: true, signal });
  document.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moved) { stop(); callbacks.click(); }
    else callbacks.drop(event);
  }, { capture: true, signal });
  for (const type of ['pointercancel', 'lostpointercapture'] as const) document.addEventListener(type, event => {
    if (drag?.pointerId === event.pointerId) callbacks.cancel(false);
  }, { capture: true, signal });
  document.addEventListener('pointerout', event => {
    if (drag?.pointerId === event.pointerId && !event.relatedTarget) callbacks.cancel(false);
  }, { capture: true, signal });
  win.addEventListener('blur', () => { if (drag) callbacks.cancel(false); }, { signal });
  document.addEventListener('keydown', event => {
    if (drag && event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      event.stopPropagation();
      callbacks.cancel(true);
    }
  }, { capture: true, signal });
  return stop;
}
