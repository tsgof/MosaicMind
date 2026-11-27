import { autoUpdate, flip, offset as gap, shift, useFloating } from '@floating-ui/react';
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ImageStyleAction } from '../../application/markdownImageStyle';
import type { ImagePresentation } from '../../domain/markdownImagePresentation';
import icons from './cherryImageStyleIcons';
import './cherryImageStylePopup.css';

const decorations = [['border', '边框'], ['shadow', '阴影'], ['radius', '圆角']] as const;
const alignments = [['left', '左对齐'], ['center', '居中'], ['right', '右对齐'], ['float-left', '左浮动'], ['float-right', '右浮动']] as const;

export function CherryImageStylePopup({ pane, offset, presentation, apply, dismiss }: {
  pane: HTMLElement; offset: number; presentation: ImagePresentation;
  apply(action: ImageStyleAction): void; dismiss(restore?: boolean): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(dismiss);
  useLayoutEffect(() => { close.current = dismiss; }, [dismiss]);
  const { refs, floatingStyles, isPositioned } = useFloating({ placement: 'bottom', strategy: 'fixed',
    whileElementsMounted: autoUpdate, middleware: [gap(7), flip({ padding: 6 }), shift({ padding: 6 })] });
  const { setReference } = refs;
  useLayoutEffect(() => {
    const host = () => pane.querySelector(`.preview-managed-image[data-source-start="${offset}"]`);
    const rebind = () => {
      const image = host()?.querySelector('img');
      if (image) setReference(image);
    };
    rebind();
    const observing = new MutationObserver(rebind);
    observing.observe(pane, { childList: true, subtree: true });
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close.current();
    };
    pane.ownerDocument.addEventListener('pointerdown', outside, true);
    return () => { observing.disconnect(); pane.ownerDocument.removeEventListener('pointerdown', outside, true); };
  }, [pane, offset, setReference]);
  useLayoutEffect(() => {
    if (isPositioned) root.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [isPositioned]);
  const button = (id: keyof typeof icons, label: string, active: boolean, action: ImageStyleAction) => <button key={id}
    type="button" className="img-tool-button" aria-label={label} aria-pressed={active} title={label} onClick={() => apply(action)}>
    <span className="img-tool-icon" aria-hidden="true" style={{ maskImage: `url(${JSON.stringify(icons[id])})` }} />
  </button>;
  return createPortal(<div ref={node => { root.current = node; refs.setFloating(node); }} className="cherry-image-style-popup"
    role="group" aria-label="图片样式工具条" style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(); }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(true); }
    }}>
    <div className="img-tool-group" aria-label="装饰" role="group">{decorations.map(([name, label]) => {
      const active = presentation.decoration?.split(' ').includes(name) ?? false;
      return button(name, label, active, { kind: 'decoration', name, enabled: !active });
    })}</div>
    <div className="img-tool-divider" />
    <div className="img-tool-group" aria-label="对齐" role="group">{alignments.map(([align, label]) =>
      button(align, label, presentation.align === align, { kind: 'align', align: presentation.align === align ? 'inline' : align }))}</div>
  </div>, pane.ownerDocument.body);
}
