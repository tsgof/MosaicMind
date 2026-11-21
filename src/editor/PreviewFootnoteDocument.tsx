import { autoUpdate, flip, hide, offset, shift, size, useFloating } from '@floating-ui/react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { VectorDocument } from '../ui/VectorDocument';
import './previewFootnoteCard.css';

const anchorSelector = 'a[data-preview-footnote-label]';
const contains = (element: Element | null, value: EventTarget | null) => value instanceof Node && !!element?.contains(value);
const anchorFrom = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLAnchorElement>(anchorSelector) : null;
const middleware = [offset(5), flip({ padding: 5 }), shift({ padding: 5 }),
  size({ padding: 5, apply: ({ availableHeight, elements }) => {
    elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
  } }), hide()];

// One transient card per preview. Existing reference clicks still use in-document anchors.
export function PreviewFootnoteDocument({ snapshot, renderFootnote, onClick, ...article }: ComponentPropsWithoutRef<'article'> & {
  snapshot: object;
  renderFootnote?: ((hash: string, backlink: ReactNode) => ReactNode) | undefined;
}) {
  const id = useId();
  const [active, setActive] = useState<{ anchor: HTMLAnchorElement; snapshot: object } | null>(null);
  const anchor = renderFootnote && active?.snapshot === snapshot ? active.anchor : null;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoreFocus = useRef(false);
  const clearTimer = () => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; } };
  const { refs, floatingStyles, isPositioned, middlewareData } = useFloating({
    open: !!anchor, elements: { reference: anchor }, strategy: 'fixed', placement: 'top', middleware, whileElementsMounted: autoUpdate,
  });
  const content = useMemo(() => anchor && renderFootnote?.(anchor.getAttribute('href') ?? '',
    <a className="preview-footnote-backlink" href={`#${anchor.id}`} aria-label={`返回正文脚注 ${anchor.textContent}`}>
      [{anchor.textContent}]
    </a>), [anchor, renderFootnote]);
  const visible = isPositioned && !middlewareData.hide?.referenceHidden;
  const dismiss = () => { clearTimer(); setActive(null); };
  const show = (next: HTMLAnchorElement) => {
    clearTimer();
    setActive(previous => previous?.anchor === next && previous.snapshot === snapshot ? previous : { anchor: next, snapshot });
  };
  const scheduleClose = (target: EventTarget | null) => {
    if (!anchor || contains(anchor, target) || contains(refs.floating.current, target)) return;
    clearTimer();
    timer.current = setTimeout(() => {
      if (anchor.matches(':focus-visible') || contains(refs.floating.current, document.activeElement) && document.activeElement?.matches(':focus-visible')) return;
      setActive(current => current?.anchor === anchor && current.snapshot === snapshot ? null : current);
    }, 180);
  };
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, [snapshot]);
  useLayoutEffect(() => {
    if (!anchor || !content || !visible) return;
    anchor.setAttribute('aria-details', id);
    const leave = (event: PointerEvent) => {
      if (!contains(anchor, event.target) && !contains(refs.floating.current, event.target)) setActive(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      if (contains(refs.floating.current, document.activeElement)) {
        restoreFocus.current = true;
        anchor.focus({ preventScroll: true });
        restoreFocus.current = false;
      }
      setActive(null);
    };
    document.addEventListener('pointerdown', leave);
    document.addEventListener('keydown', escape, true);
    return () => {
      anchor.removeAttribute('aria-details');
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('keydown', escape, true);
    };
  }, [anchor, content, id, refs.floating, visible]);

  return <>
    <VectorDocument {...article} as="article"
      onPointerOver={event => {
        const next = anchorFrom(event.target);
        if (renderFootnote && next && event.pointerType !== 'touch') show(next);
      }}
      onPointerOut={event => { if (anchorFrom(event.target) === anchor) scheduleClose(event.relatedTarget); }}
      onFocus={event => {
        const next = anchorFrom(event.target);
        if (renderFootnote && next?.matches(':focus-visible') && !restoreFocus.current) show(next);
      }}
      onBlur={event => {
        if (anchorFrom(event.target) === anchor && !contains(refs.floating.current, event.relatedTarget)) dismiss();
      }}
      onKeyDown={event => {
        if (event.key !== 'ArrowDown' || event.nativeEvent.isComposing || event.keyCode === 229 ||
            anchorFrom(event.target) !== anchor || !visible) return;
        const link = refs.floating.current?.querySelector<HTMLAnchorElement>('.preview-footnote-backlink');
        if (link) { event.preventDefault(); event.stopPropagation(); link.focus(); }
      }}
      onClick={event => {
        if (anchorFrom(event.target)) dismiss();
        onClick?.(event);
      }} />
    {anchor && content && createPortal(
      <div id={id} ref={refs.setFloating} style={{ ...floatingStyles, visibility: visible ? 'visible' : 'hidden' }}
        className="cherry-previewer-footnote-ref-hover-handler mosaic-footnote-card" role="region" aria-labelledby={`${id}-title`}
        onPointerEnter={clearTimer} onPointerLeave={event => scheduleClose(event.relatedTarget)}
        onBlur={event => {
          if (!contains(event.currentTarget, event.relatedTarget) && !contains(anchor, event.relatedTarget)) dismiss();
        }}>
        <div id={`${id}-title`} className="cherry-ref-bubble-card__title">{anchor.textContent}. {anchor.dataset.previewFootnoteLabel}</div>
        <div className="cherry-ref-bubble-card__content" onClick={event => {
          if (!(event.target instanceof Element) || !event.target.closest('.preview-footnote-backlink')) return;
          restoreFocus.current = true;
          anchor.focus({ preventScroll: true });
          restoreFocus.current = false;
          dismiss();
        }}>{content}</div>
        <div className="cherry-ref-bubble-card__foot" />
      </div>, document.body,
    )}
  </>;
}
