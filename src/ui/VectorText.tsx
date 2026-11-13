import { memo, type CSSProperties } from 'react';
import { useVectorLines } from './useVectorLines';
import './vector.css';

/** HTML reserves intrinsic space and semantics; only SVG paints the label. */
export const VectorText = memo(function VectorText({
  children,
  className = '',
  style,
  wrap = false,
}: {
  children: string | number | boolean | null | undefined;
  className?: string;
  style?: CSSProperties;
  wrap?: boolean;
}) {
  const label = typeof children === 'string' || typeof children === 'number' ? String(children) : '';
  const { metrics, lines } = useVectorLines(label, wrap);
  if (children === null || children === undefined || typeof children === 'boolean') return null;
  return (
    <span className={`vector-text ${className}`} style={style} data-vector-wrap={wrap || undefined}>
      <span ref={metrics} className="vector-text-metrics" data-vector-label={label} aria-hidden="true" />
      <svg className="vector-text-paint" role="presentation" focusable="false" width="100%" height="100%">
        {wrap && lines.length ? (
          lines.map((line, index) => (
            <text key={index} x={line.x} y={line.y} dy=".35em" fill="currentColor">
              {line.text}
            </text>
          ))
        ) : (
          <text x="0" y="50%" dy=".35em" fill="currentColor">
            {label}
          </text>
        )}
      </svg>
    </span>
  );
});
