import type { CSSProperties, ReactNode } from 'react';
import './vector.css';

/** HTML reserves intrinsic space and semantics; only SVG paints the label. */
export function VectorText({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  if (children === null || children === undefined || typeof children === 'boolean') return null;
  const label = String(children);
  return <span className={`vector-text ${className}`} style={style}>
    <span className="vector-text-metrics" data-vector-label={label} aria-hidden="true" />
    <svg className="vector-text-paint" role="img" aria-label={label} focusable="false" width="100%" height="100%">
      <text x="0" y="50%" dy=".35em" fill="currentColor">{label}</text>
    </svg>
  </span>;
}
