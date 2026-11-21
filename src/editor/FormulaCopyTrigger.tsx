import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MarkdownFormulaSource } from '../services/markdownFormulaSource';
import './formulaCopyBubble.css';

type Opening = { x: number; y: number; formula: MarkdownFormulaSource };
const contains = (element: Element | null, target: EventTarget | null) => target instanceof Node && !!element?.contains(target);
const viewportPoint = (position: number, edge: number, size: number) => Math.max(4, Math.min(position, edge - size - 4));

export function FormulaCopyTrigger({ formula, canCopy, children }: {
  formula: MarkdownFormulaSource; canCopy(): boolean; children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLButtonElement>(null);
  const latex = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const copying = useRef(false);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ formula: MarkdownFormulaSource; message: string; success?: boolean } | null>(null);
  const open = opening?.formula === formula ? opening : null;
  function close(restoreFocus = false) {
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
    setOpening(null);
  }
  useLayoutEffect(() => {
    if (!open) return;
    group.current?.focus({ preventScroll: true });
    const outside = (event: Event) => {
      if (!contains(trigger.current, event.target) && !contains(bubble.current, event.target)) setOpening(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      trigger.current?.focus({ preventScroll: true });
      setOpening(null);
    };
    const moved = () => {
      if (contains(bubble.current, document.activeElement)) trigger.current?.focus({ preventScroll: true });
      setOpening(null);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', moved);
    };
  }, [open]);
  useEffect(() => {
    if (!feedback?.success) return;
    const timer = setTimeout(() => setFeedback(null), 1600);
    return () => clearTimeout(timer);
  }, [feedback]);
  const showLatex = () => {
    setExpanded(true);
    // The submenu is mounted; reveal it before moving focus after this event.
    requestAnimationFrame(() => latex.current?.focus({ preventScroll: true }));
  };
  return (
    <span className="preview-formula">
      <button ref={trigger} className="preview-formula-trigger" type="button" title="公式操作"
        aria-label={`公式操作：${formula.latex.slice(0, 96)}`} aria-expanded={!!open} aria-controls={open ? id : undefined}
        onClick={event => {
          if (open) { close(true); return; }
          if (!canCopy()) { setFeedback({ formula, message: '预览正在更新，请稍后再复制' }); return; }
          const rect = event.currentTarget.getBoundingClientRect();
          const x = event.detail ? event.clientX : rect.left;
          const y = event.detail ? event.clientY : rect.bottom;
          setFeedback(null);
          setExpanded(false);
          setOpening({ formula, x: viewportPoint(x, document.documentElement.clientWidth, 88),
            y: viewportPoint(y, window.innerHeight, 80) });
        }}>{children}</button>
      <span className="preview-formula-feedback" role="status" data-reading-search-ignore>
        {feedback?.formula === formula ? feedback.message : ''}
      </span>
      {open && createPortal(
        // The configured R04 branch of Cherry 0.11.13 FormulaHandler.drawBubble.
        <div id={id} ref={bubble} role="group" aria-label="公式操作" className="formula-utils-bubble-container"
          style={{ left: open.x, top: open.y }} onKeyDown={event => {
            if (event.key === 'Tab' && (event.shiftKey ? event.target === group.current : event.target === latex.current || !expanded)) close(true);
          }}>
          <div className="formula-utils-btn formula-utils-code" onPointerEnter={() => setExpanded(true)}
            onPointerLeave={() => { if (document.activeElement !== latex.current) setExpanded(false); }}>
            <button ref={group} type="button" aria-expanded={expanded} aria-controls={`${id}-code`} onClick={showLatex}
              onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); showLatex(); } }}>输出代码</button>
            <div id={`${id}-code`} className="formula-utils-submenu formula-utils-code-submenu" hidden={!expanded}>
              <div className="formula-utils-submenu-btn formula-utils-code-latex">
                <button ref={latex} type="button" data-name="latex" aria-disabled={busy} onClick={async event => {
                  if (!event.nativeEvent.isTrusted || copying.current) return;
                  if (!canCopy()) { setFeedback({ formula, message: '预览正在更新，请稍后再复制' }); return; }
                  const popup = bubble.current;
                  copying.current = true;
                  setBusy(true);
                  try {
                    await navigator.clipboard.writeText(open.formula.latex);
                    setFeedback({ formula, message: '已复制 LaTeX', success: true });
                    if (popup === bubble.current && contains(popup, document.activeElement)) close(true);
                    else setOpening(current => current === open ? null : current);
                  } catch {
                    setFeedback({ formula, message: '复制失败，可重试' });
                  } finally {
                    copying.current = false;
                    setBusy(false);
                  }
                }}>latex</button>
              </div>
            </div>
          </div>
        </div>, document.body,
      )}
    </span>
  );
}
