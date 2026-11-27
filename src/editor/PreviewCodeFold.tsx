import { useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { PreviewCodeActions } from './PreviewObjectActions';
import { revealCodeEvent } from './previewCodeMatch';
import './previewCodeBlock.css';

// Tencent Cherry Markdown 0.11.13 (Apache-2.0): uEA75-expand.svg and
// uEA76-unExpand.svg. Original paths; use the host button's currentColor.
function FoldIcon({ expanded }: { expanded: boolean }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox={expanded ? '3.594 3.476 12.811 12.811' : '3.594 3.713 12.811 12.811'} fill="currentColor">
    <path fillRule="evenodd" d={expanded
      ? 'M10 6.43935L15.5303 11.9697C15.8232 12.2626 15.8232 12.7374 15.5303 13.0303C15.2374 13.3232 14.7626 13.3232 14.4697 13.0303L10 8.56067L5.53033 13.0303C5.23744 13.3232 4.76256 13.3232 4.46967 13.0303C4.17678 12.7374 4.17678 12.2626 4.46967 11.9697L10 6.43935Z'
      : 'M10 13.5607L15.5303 8.03032C15.8232 7.73743 15.8232 7.26256 15.5303 6.96966C15.2374 6.67677 14.7626 6.67677 14.4697 6.96966L10 11.4393L5.53033 6.96966C5.23744 6.67677 4.76256 6.67677 4.46967 6.96966C4.17678 7.26256 4.17678 7.73743 4.46967 8.03032L10 13.5607Z'} />
  </svg>;
}

export function FoldablePreviewCode({ children, location, value, language, allowed }: {
  children: ReactNode;
  location: { 'data-source-start': number | undefined; 'data-source-end': number | undefined };
  value: string;
  language: unknown;
  allowed?: (() => boolean) | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const code = useRef<HTMLDivElement>(null);
  const expand = useRef<HTMLButtonElement>(null), collapse = useRef<HTMLButtonElement>(null);
  const transferFocus = useRef<'keyboard' | 'pointer' | null>(null);
  useLayoutEffect(() => {
    const block = code.current;
    const reveal = () => setExpanded(true);
    block?.addEventListener(revealCodeEvent, reveal);
    return () => block?.removeEventListener(revealCodeEvent, reveal);
  }, []);
  useLayoutEffect(() => {
    if (!transferFocus.current) return;
    (expanded ? collapse : expand).current?.focus({ preventScroll: transferFocus.current === 'pointer' });
    transferFocus.current = null;
  }, [expanded]);
  function toggle(event: MouseEvent<HTMLButtonElement>) {
    transferFocus.current = event.detail === 0 ? 'keyboard' : 'pointer';
    setExpanded(!expanded);
  }
  return <div {...location} className="preview-code preview-code-foldable" data-fenced-code ref={code}>
    <PreviewCodeActions blockFrom={location['data-source-start']} value={value} language={language} allowed={allowed} beforeCopy={
      <button ref={collapse} type="button" hidden={!expanded} className="preview-code-fold-toggle cherry-unExpand-code-block"
        aria-label="收起代码块" title="收起代码块" aria-expanded={true} aria-controls={id} onClick={toggle}>
        <FoldIcon expanded />
      </button>
    } />
    <div className="preview-code-fold-body" id={id} data-code-folded={!expanded ? "" : undefined}>
      {children}
      <div hidden={expanded} className="cherry-mask-code-block" data-reading-search-ignore>
        <button ref={expand} type="button" className="preview-code-fold-toggle expand-btn"
          aria-label="展开代码块" title="展开代码块" aria-expanded={false} aria-controls={id} onClick={toggle}>
          <FoldIcon expanded={false} />
        </button>
      </div>
    </div>
  </div>;
}
