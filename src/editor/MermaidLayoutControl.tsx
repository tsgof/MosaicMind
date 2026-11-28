import { useLayoutEffect, useRef, useState } from 'react';
import { defaultMermaidLayout, mermaidAlignments, mermaidHeightMax, mermaidHeightMin, mermaidWidths, validMermaidHeight, type MermaidLayout } from '../domain/mermaidLayout';
import { VectorButton } from '../ui/VectorButton';
import { VectorField } from '../ui/VectorField';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorSelect } from '../ui/VectorSelect';

export function MermaidLayoutControl({ ready, saved, apply }: { ready: boolean; saved: MermaidLayout; apply(layout: MermaidLayout): void }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(saved), [error, setError] = useState('');
  const [height, setHeight] = useState(saved.height?.toString() ?? '');
  const [badHeightInput, setBadHeightInput] = useState(false);
  const requestedHeight = height === '' ? undefined : Number(height);
  const validHeight = !badHeightInput && (requestedHeight === undefined || /^\d+$/u.test(height) && validMermaidHeight(requestedHeight));
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!ready) { setOpen(false); setError(''); }
  }, [ready]);
  const close = () => { setOpen(false); setError(''); trigger.current?.focus({ preventScroll: true }); };
  const changed = draft.width !== saved.width || draft.align !== saved.align || requestedHeight !== saved.height;
  return <div className="mermaid-layout-control">
    <VectorButton ref={trigger} type="button" disabled={!ready} aria-expanded={open && ready} onClick={() => {
      if (open) close(); else { setDraft(saved); setHeight(saved.height?.toString() ?? ''); setBadHeightInput(false); setOpen(true); }
    }}>图表布局</VectorButton>
    {open && ready && <div className="mermaid-layout-options" role="group" aria-label="图表布局设置" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
    }}>
      <VectorCopy as="label">宽度 <VectorSelect value={draft.width} onChange={event => setDraft({ ...draft, width: event.target.value as MermaidLayout['width'] })}>
        {mermaidWidths.map(width => <option key={width} value={width}>{width === 'auto' ? '自动' : width}</option>)}
      </VectorSelect></VectorCopy>
      <VectorCopy as="label">对齐 <VectorSelect value={draft.align} onChange={event => setDraft({ ...draft, align: event.target.value as MermaidLayout['align'] })}>
        {mermaidAlignments.map(align => <option key={align} value={align}>{{ left: '左对齐', center: '居中', right: '右对齐' }[align]}</option>)}
      </VectorSelect></VectorCopy>
      <VectorCopy as="label">高度（px） <VectorField type="number" min={mermaidHeightMin} max={mermaidHeightMax} step={1}
        value={height} placeholder="自动" aria-invalid={!validHeight} onChange={event => {
          setHeight(event.currentTarget.value); setBadHeightInput(event.currentTarget.validity.badInput);
        }} />
      </VectorCopy>
      <VectorButton type="button" onClick={() => { setDraft(defaultMermaidLayout); setHeight(''); setBadHeightInput(false); }}>恢复默认</VectorButton>
      <VectorButton type="button" disabled={!changed || !validHeight} onClick={() => {
        try { apply({ width: draft.width, align: draft.align, ...(requestedHeight === undefined ? {} : { height: requestedHeight }) }); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>应用布局</VectorButton>
      <VectorButton type="button" onClick={close}>取消</VectorButton>
      {!validHeight && <VectorCopy as="span" role="alert">高度须为 {mermaidHeightMin}–{mermaidHeightMax} 的整数，留空为自动。</VectorCopy>}
      {error && <VectorCopy as="span" role="alert">{error}</VectorCopy>}
    </div>}
  </div>;
}
