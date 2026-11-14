import { memo, type CSSProperties } from 'react';
import './vector.css';

/** Short copy follows native typography, selection and zoom. */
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
  if (children === null || children === undefined || typeof children === 'boolean') return null;
  return (
    <span className={`vector-text ${className}`} style={style} data-vector-wrap={wrap || undefined}>
      {label}
    </span>
  );
});
