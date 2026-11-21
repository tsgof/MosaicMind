import { useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import './mermaidSourceTabs.css';

export type MermaidTab = 'preview' | 'source';
const tabs = [ ['preview', '预览'], ['source', '源码'] ] as const;

export function MermaidSourceTabs({ value, onChange, actions, preview, source }: {
  value: MermaidTab; onChange(value: MermaidTab): void; actions?: ReactNode; preview: ReactNode; source: ReactNode;
}) {
  const id = useId();
  const buttons = useRef<Partial<Record<MermaidTab, HTMLButtonElement | null>>>({});
  function keydown(event: KeyboardEvent<HTMLButtonElement>, tab: MermaidTab) {
    let next: MermaidTab;
    if (event.key === 'Home') next = 'preview';
    else if (event.key === 'End') next = 'source';
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') next = tab === 'source' ? 'preview' : 'source';
    else return;
    event.preventDefault();
    onChange(next);
    buttons.current[next]?.focus({ preventScroll: true });
  }
  return <>
    <div className="cherry-mermaid-source-toolbar" data-reading-search-ignore>
      <div className="cherry-mermaid-source-toolbar-switch" role="tablist" aria-label="Mermaid 图表视图">
        {tabs.map(([mode, label]) => <button key={mode} ref={node => { buttons.current[mode] = node; }}
          id={`${id}-${mode}-tab`} type="button" className="cherry-mermaid-source-toolbar-tab" data-mode={mode}
          role="tab" aria-selected={value === mode} tabIndex={value === mode ? 0 : -1} aria-controls={`${id}-${mode}-panel`}
          onClick={() => onChange(mode)} onKeyDown={event => keydown(event, mode)}>{label}</button>)}
        <span className="cherry-mermaid-source-toolbar-slider" data-mode={value} aria-hidden="true" />
      </div>
      {actions}
    </div>
    <div className="cherry-mermaid-source-toolbar-panel" data-mode="preview" id={`${id}-preview-panel`}
      role="tabpanel" aria-labelledby={`${id}-preview-tab`} hidden={value !== 'preview'} tabIndex={0}>{preview}</div>
    <div className="cherry-mermaid-source-toolbar-panel" data-mode="source" id={`${id}-source-panel`}
      role="tabpanel" aria-labelledby={`${id}-source-tab`} hidden={value !== 'source'} tabIndex={0}>{value === 'source' ? source : null}</div>
  </>;
}
