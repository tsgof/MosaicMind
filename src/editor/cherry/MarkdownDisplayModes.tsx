import { useRef, useState } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import type { markdownSettings } from '../markdownSettings';
import { markdownDisplayModes, type DisplayMode } from './markdownDisplayModeOptions';
import './markdownEditorControls.css';
import './markdownModeRail.css';

const glyphs = {
  source: <><path d="m8 7-5 5 5 5m8-10 5 5-5 5"/><path className="mode-glyph-accent" d="m14 5-4 14"/></>,
  split: <><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M12 5v14M6 10h3m-3 4h3"/><path className="mode-glyph-accent" d="M15 10h3m-3 4h2"/></>,
  live: <><path d="M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M7 11h3m-3 5h4"/><path className="mode-glyph-accent" d="m13 14 1-3.6 5.2-5.2a1.7 1.7 0 0 1 2.4 2.4l-5.2 5.2L13 14Z"/></>,
  preview: <><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle className="mode-glyph-accent" cx="12" cy="12" r="2.6"/></>,
} satisfies Record<DisplayMode, React.ReactNode>;

export function MarkdownDisplayModes({ mode, change }: { mode: DisplayMode; change(mode: DisplayMode): void }) {
  return <div className="markdown-display-modes" role="group" aria-label="Markdown 显示方式">
    {markdownDisplayModes.map(([value, label]) => <span className="markdown-mode-option" key={value}>
      <VectorButton type="button" aria-label={label} aria-pressed={mode === value}
        onMouseDown={event => event.preventDefault()} onClick={() => change(value)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{glyphs[value]}</svg>
      </VectorButton>
      <span className="markdown-mode-hint" aria-hidden="true">{label}</span>
    </span>)}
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
