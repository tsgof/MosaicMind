import type { CSSProperties } from 'react';
import './vector.css';

export function VectorSurface({ tone = 'panel', edge }: { tone?: 'panel' | 'background' | 'surface'; edge?: 'top' | 'bottom' | 'left' | 'right' }) {
  const lines = {
    top: { x1: '0', y1: '0', x2: '100%', y2: '0' },
    bottom: { x1: '0', y1: '100%', x2: '100%', y2: '100%' },
    left: { x1: '0', y1: '0', x2: '0', y2: '100%' },
    right: { x1: '100%', y1: '0', x2: '100%', y2: '100%' },
  };
  return <svg className="vector-surface" style={{ '--vector-surface-fill': `var(--${tone === 'background' ? 'bg' : tone})` } as CSSProperties} aria-hidden="true" focusable="false" width="100%" height="100%">
    <rect width="100%" height="100%" fill="var(--vector-surface-fill)" />
    {edge && <line {...lines[edge]} stroke="var(--border)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
  </svg>;
}
