import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MarkdownFormulaSource } from '../services/markdownFormulaSource';
import { downloadFormulaImage, formulaImage, writeFormulaClipboard } from '../services/markdownFormulaOutput';
import { FormulaSvgError, writeFormulaSvgClipboard } from '../services/formulaSvgClipboard';
import './formulaCopyBubble.css';

const groups = [
  { name: 'img', label: '输出图片', options: ['svg', 'png', 'jpg'] },
  { name: 'code', label: '输出代码', options: ['latex', 'html', 'svgcode'] },
  { name: 'word', label: '输出mathml', options: ['mathml'] },
  { name: 'transfer', label: '转义', options: ['\\', '$', '$$'] },
] as const;
type Group = typeof groups[number]['name'];
type Output = typeof groups[number]['options'][number];
const optionLabels: Partial<Record<Output, string>> = { '\\': '反斜杠', '$': '$包裹', '$$': '$$包裹' };
const copyLabels: Partial<Record<Output, string>> = { latex: 'LaTeX', html: '公式富文本', mathml: 'MathML' };
type Opening = { x: number; y: number; formula: MarkdownFormulaSource };
const contains = (element: Element | null, target: EventTarget | null) => target instanceof Node && !!element?.contains(target);
const viewportPoint = (position: number, edge: number, size: number) => Math.max(4, Math.min(position, edge - size - 4));

export function FormulaCopyTrigger({ formula, canCopy, children }: {
  formula: MarkdownFormulaSource; canCopy(): boolean; children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const copying = useRef(false);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [expanded, setExpanded] = useState<Group | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ formula: MarkdownFormulaSource; message: string; success?: boolean } | null>(null);
  const open = opening?.formula === formula ? opening : null;
  function close(restoreFocus = false) {
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
    setOpening(null);
    setFeedback(current => current?.success ? current : null);
  }
  useLayoutEffect(() => {
    if (!open) return;
    group.current?.focus({ preventScroll: true });
    const dismiss = () => {
      setOpening(null);
      setFeedback(current => current?.success ? current : null);
    };
    const outside = (event: Event) => {
      if (!contains(trigger.current, event.target) && !contains(bubble.current, event.target)) dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      trigger.current?.focus({ preventScroll: true });
      dismiss();
    };
    const moved = (event: Event) => {
      if (event.type === 'scroll' && contains(bubble.current, event.target)) return;
      if (contains(bubble.current, document.activeElement)) trigger.current?.focus({ preventScroll: true });
      dismiss();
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
  function showOptions(name: Group) {
    setExpanded(name);
    requestAnimationFrame(() => bubble.current?.querySelector<HTMLButtonElement>(`#${CSS.escape(`${id}-${name}`)} button`)?.focus({ preventScroll: true }));
  }
  async function output(event: MouseEvent<HTMLButtonElement>, format: Output) {
    if (!open) return;
    if (!event.nativeEvent.isTrusted || copying.current) return;
    if (!canCopy()) { setFeedback({ formula, message: '预览正在更新，请稍后再复制' }); return; }
    const popup = bubble.current;
    copying.current = true;
    setBusy(true);
    const isImage = format === 'png' || format === 'jpg';
    const isVector = format === 'svg' || format === 'svgcode';
    const current = () => popup === bubble.current && canCopy();
    try {
      let message: string;
      if (isVector) {
        setFeedback({ formula, message: '正在生成便携 SVG…' });
        const generate = () => import('../services/markdownFormulaSvg').then(module => module.formulaSvg(open.formula));
        if (format === 'svgcode') {
          await writeFormulaSvgClipboard(generate, current);
          if (!current()) return;
          message = '已复制 SVG 源码';
        } else {
          const svg = await generate();
          if (!current()) return;
          downloadFormulaImage(new Blob([svg], { type: 'image/svg+xml' }), 'svg');
          message = '已请求下载便携 SVG';
        }
      } else if (isImage) {
        const image = await formulaImage(open.formula, format);
        if (popup !== bubble.current || !canCopy()) return;
        downloadFormulaImage(image, format);
        message = '已请求下载公式图片';
      } else {
        await writeFormulaClipboard(open.formula, format);
        message = `已复制 ${copyLabels[format] ?? optionLabels[format]}`;
      }
      setFeedback({ formula, message, success: true });
      if (popup === bubble.current && contains(popup, document.activeElement)) close(true);
      else setOpening(current => current === open ? null : current);
    } catch (error) {
      if (popup === bubble.current) setFeedback({ formula, message: isVector ?
        `SVG 生成或输出失败：${error instanceof FormulaSvgError ? error.message : '请检查公式或输出权限，可重试'}` : isImage ? '图片生成失败：公式无效、尺寸超限或下载不可用' :
        format === 'mathml' ? 'MathML 复制失败：请检查公式或剪贴板权限' :
        format === 'html' ? '公式富文本复制失败：请检查公式或剪贴板权限，可重试' : '复制失败，可重试' });
    } finally {
      copying.current = false;
      setBusy(false);
    }
  }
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
          setExpanded(null);
          setOpening({ formula, x: viewportPoint(x, document.documentElement.clientWidth, 350),
            y: viewportPoint(y, window.innerHeight, 161) });
        }}>{children}</button>
      <span className="preview-formula-feedback" role="status" data-reading-search-ignore>
        {feedback?.formula === formula ? feedback.message : ''}
      </span>
      {open && createPortal(
        // Group order and geometry adapted from Cherry 0.11.13 FormulaHandler.drawBubble.
        <div id={id} ref={bubble} role="group" aria-label="公式操作" aria-busy={busy} className="formula-utils-bubble-container"
          style={{ left: open.x, top: open.y, '--formula-submenu-height': `${Math.max(0, window.innerHeight - open.y - 40)}px` } as CSSProperties} onKeyDown={event => {
            if (event.key !== 'Tab') return;
            const visible = Array.from(event.currentTarget.querySelectorAll('button')).filter(button => !button.closest('[hidden]'));
            if (event.target === (event.shiftKey ? visible[0] : visible.at(-1))) close(true);
          }}>
          {groups.map(({ name, label, options }) => (
            <div key={name} className={`formula-utils-btn formula-utils-${name}`} onPointerEnter={() => setExpanded(name)}
              onPointerLeave={event => {
                if (!event.currentTarget.querySelector('.formula-utils-submenu')?.contains(document.activeElement)) {
                  setExpanded(current => current === name ? null : current);
                }
              }}>
              <button ref={name === 'code' ? group : undefined} type="button" aria-expanded={expanded === name}
                aria-controls={`${id}-${name}`} onClick={() => showOptions(name)} onFocus={() => setExpanded(current => current === name ? current : null)}
                onKeyDown={event => {
                  if (event.key === 'ArrowDown' && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); showOptions(name); }
                }}>{label}</button>
              <div id={`${id}-${name}`} className={`formula-utils-submenu formula-utils-${name}-submenu`} hidden={expanded !== name}>
                {options.map(option => (
                  <div key={option} className="formula-utils-submenu-btn">
                    <button type="button" data-name={option} aria-disabled={busy} onClick={event => void output(event, option)}>{optionLabels[option] ?? option}</button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>, document.body,
      )}
    </span>
  );
}
