import { useRef, useState } from 'react';
import { defaultMermaidLayout, mermaidAlignments, mermaidWidths, type MermaidLayout } from '../domain/mermaidLayout';
import { VectorButton } from '../ui/VectorButton';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorSelect } from '../ui/VectorSelect';

export function MermaidLayoutControl({ saved, apply }: { saved: MermaidLayout; apply(layout: MermaidLayout): void }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(saved), [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); setError(''); trigger.current?.focus({ preventScroll: true }); };
  const changed = draft.width !== saved.width || draft.align !== saved.align;
  return <div className="mermaid-layout-control">
    <VectorButton ref={trigger} type="button" aria-expanded={open} onClick={() => {
      if (open) close(); else { setDraft(saved); setOpen(true); }
    }}>图表布局</VectorButton>
    {open && <div className="mermaid-layout-options" role="group" aria-label="图表布局设置" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
    }}>
      <VectorCopy as="label">宽度 <VectorSelect value={draft.width} onChange={event => setDraft({ ...draft, width: event.target.value as MermaidLayout['width'] })}>
        {mermaidWidths.map(width => <option key={width} value={width}>{width === 'auto' ? '自动' : width}</option>)}
      </VectorSelect></VectorCopy>
      <VectorCopy as="label">对齐 <VectorSelect value={draft.align} onChange={event => setDraft({ ...draft, align: event.target.value as MermaidLayout['align'] })}>
        {mermaidAlignments.map(align => <option key={align} value={align}>{{ left: '左对齐', center: '居中', right: '右对齐' }[align]}</option>)}
      </VectorSelect></VectorCopy>
      <VectorButton type="button" onClick={() => setDraft(defaultMermaidLayout)}>恢复默认</VectorButton>
      <VectorButton type="button" disabled={!changed} onClick={() => {
        try { apply(draft); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>应用布局</VectorButton>
      <VectorButton type="button" onClick={close}>取消</VectorButton>
      {error && <VectorCopy as="span" role="alert">{error}</VectorCopy>}
    </div>}
  </div>;
}
