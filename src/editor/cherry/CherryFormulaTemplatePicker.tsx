import { autoUpdate, flip, shift, size, useFloating } from '@floating-ui/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import { formulaTemplateCategories, type FormulaTemplate } from '../../domain/markdownFormulaTemplates';
import './cherryFormulaTemplatePicker.css';

const previews = new Map<string, string>();
function preview(item: FormulaTemplate) {
  let html = previews.get(item.id);
  if (html === undefined) {
    html = katex.renderToString(item.latex, { trust: false, throwOnError: false, displayMode: item.block, output: 'html' });
    previews.set(item.id, html);
  }
  return html;
}

export function CherryFormulaTemplatePicker({ anchor, select, dismiss }: {
  anchor: HTMLElement; select(templateId: string): void; dismiss(restore: boolean): void;
}) {
  const [main, setMain] = useState(0);
  const [sections, setSections] = useState([0, 0, 0]);
  const active = formulaTemplateCategories[main]!;
  const sub = sections[main]!;
  const grid = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const actions = useRef({ dismiss });
  useLayoutEffect(() => { actions.current = { dismiss }; }, [dismiss]);
  const { refs, floatingStyles, isPositioned } = useFloating({ open: true, elements: { reference: anchor },
    strategy: 'fixed', placement: 'bottom-end', whileElementsMounted: autoUpdate,
    middleware: [flip({ padding: 6 }), shift({ padding: 6 }), size({ padding: 6, apply: ({ availableHeight, elements }) => {
      elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
    } })],
  });
  useLayoutEffect(() => {
    if (!isPositioned) return;
    const doc = anchor.ownerDocument;
    root.current?.querySelector('button')?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) actions.current.dismiss(false);
    };
    doc.addEventListener('pointerdown', outside, true);
    return () => doc.removeEventListener('pointerdown', outside, true);
  }, [anchor, isPositioned]);
  useLayoutEffect(() => { if (grid.current) grid.current.scrollTop = 0; }, [main, sub]);

  return createPortal(<div ref={node => { root.current = node; refs.setFloating(node); }}
    className="cherry-insert-formula-wrappler" role="group" aria-label="公式模板选择器" style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(false); }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(true); }
    }}>
    <nav className="cherry-formula-nav" aria-label="公式主分类">
      {formulaTemplateCategories.map((group, i) => <button key={group.label} type="button" className="cherry-formula-main-tab"
        aria-pressed={i === main} onClick={() => setMain(i)}>{group.label}</button>)}
    </nav>
    <div className="cherry-formula-content">
      <nav className="cherry-formula-sub-nav" aria-label="公式子分类">
        {active.sections.map((section, i) => <button key={section.label} type="button" className="cherry-formula-sub-tab" aria-pressed={i === sub}
          onClick={() => setSections(previous => previous.map((value, index) => index === main ? i : value))}>{section.label}</button>)}
      </nav>
      <div ref={grid} className="cherry-formula-grid-wrapper">
        {active.sections[sub]!.groups.map(group => <div className="cherry-formula-grid-group" key={group.label}>
          {group.label && <div className="cherry-formula-grid-group-title">{group.label}</div>}
          <div className="cherry-formula-grid-items">
            {group.items.map(item => <button key={item.id} type="button" className={`cherry-formula-item ${main === 1 ? 'cherry-formula-item-large' : 'cherry-formula-item-light'}`}
              title={item.label} aria-label={item.label} onClick={() => select(item.id)}>
              <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: preview(item) }} />
            </button>)}
          </div>
        </div>)}
      </div>
    </div>
  </div>, anchor.ownerDocument.body);
}
