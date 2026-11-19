import { useRef, useState } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import { VectorSelect } from '../../ui/VectorSelect';
import type { markdownSettings } from '../markdownSettings';
import { markdownDisplayModes, type DisplayMode } from './markdownDisplayModeOptions';
import './markdownEditorControls.css';

export function MarkdownDisplayModes({ mode, change, compact = false }: { mode: DisplayMode; change(mode: DisplayMode): void; compact?: boolean }) {
  return <div className="markdown-display-modes" data-compact={compact || undefined} role="group" aria-label="Markdown 显示方式">
    <div className="markdown-mode-buttons">
      {markdownDisplayModes.map(([value, label]) => <VectorButton key={value} type="button" aria-pressed={mode === value}
        onMouseDown={event => event.preventDefault()} onClick={() => change(value)}>{label}</VectorButton>)}
    </div>
    <div className="markdown-mode-select">
      {compact && <span aria-hidden="true">显示 </span>}
      <VectorSelect aria-label="Markdown 显示方式" value={mode} onChange={event => {
        const next = markdownDisplayModes.find(([id]) => id === event.target.value);
        if (next) change(next[0]);
      }}>{markdownDisplayModes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</VectorSelect>
    </div>
  </div>;
}

export function MarkdownSplitHandle({ settings, split, composing }: { settings: typeof markdownSettings; split: number; composing(): boolean }) {
  const drag = useRef<{ id: number; left: number; width: number; ratio: number } | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const clamp = (ratio: number) => Math.max(30, Math.min(70, Math.round(ratio)));
  const commit = (ratio: number) => {
    if (!composing() && ratio !== settings.getState().value.split) void settings.getState().change({ split: ratio });
  };
  return <div className="markdown-split-handle" role="separator" aria-label="调整分栏比例" aria-orientation="vertical"
    aria-valuemin={30} aria-valuemax={70} aria-valuenow={pending ?? split} tabIndex={0}
    style={{ left: `${pending ?? split}%` }}
    ref={node => { if (node && pending !== null) node.parentElement?.style.setProperty('--markdown-split-drag', `${pending}%`); else if (node) node.parentElement?.style.removeProperty('--markdown-split-drag');
      const parent = node?.parentElement; return () => { parent?.style.removeProperty('--markdown-split-drag'); };  }}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0 || composing()) { event.preventDefault(); return; }
      const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
      drag.current = { id: event.pointerId, left: bounds.left, width: bounds.width, ratio: split };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const current = drag.current;
      if (current?.id !== event.pointerId || composing()) return;
      current.ratio = clamp((event.clientX - current.left) / current.width * 100);
      setPending(current.ratio);
    }}
    onPointerUp={event => {
      const current = drag.current;
      if (current?.id !== event.pointerId) return;
      drag.current = null; setPending(null); commit(current.ratio);
    }}
    onLostPointerCapture={() => { drag.current = null; setPending(null); }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || composing()) return;
      const next = { ArrowLeft: split - 1, ArrowRight: split + 1, Home: 30, End: 70 }[event.key];
      if (typeof next !== 'number') return;
      event.preventDefault(); commit(clamp(next));
    }} />;
}
