import { useEffect, useState } from 'react';
import { VectorButton } from '../ui/VectorButton';
import { CherryCopyIcon } from './CherryCopyIcon';
import './previewObjectActions.css';

export function PreviewCopyAction({
  value,
  label,
  allowed,
  useCherryIcon = false,
}: {
  value: string;
  label: string;
  allowed?: (() => boolean) | undefined;
  useCherryIcon?: boolean;
}) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed' | 'unavailable'>('idle');
  useEffect(() => {
    if (!useCherryIcon || state !== 'copied') return;
    const timer = setTimeout(() => setState('idle'), 1000);
    return () => clearTimeout(timer);
  }, [state, useCherryIcon]);
  return (
    <span className="preview-copy" data-copy-status={state} data-reading-search-ignore>
      <VectorButton
        type="button"
        aria-label={label}
        title={label}
        disabled={state === 'copying'}
        onClick={async () => {
          if (allowed && !allowed()) { setState('unavailable'); return; }
          setState('copying');
          try {
            await navigator.clipboard.writeText(value);
            setState('copied');
          } catch {
            setState('failed');
          }
        }}
      >
        {useCherryIcon ? <CherryCopyIcon success={state === 'copied'} /> : label}
      </VectorButton>
      <span role="status">{state === 'copied' ? '已复制' : state === 'failed' ? '复制失败，可重试' : state === 'unavailable' ? '预览正在更新，请稍后再复制' : ''}</span>
    </span>
  );
}
