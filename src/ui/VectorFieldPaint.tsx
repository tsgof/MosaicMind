import { useId } from 'react';
import type { FieldPaint, FieldStyle } from './vectorFieldGeometry';

export function VectorFieldFrame({ style }: { style: FieldStyle | undefined }) {
  return <>
      {style && (
        <svg className="vector-field-frame" width="100%" height="100%" aria-hidden="true" focusable="false">
          <rect x={style.borderWidth / 2} y={style.borderWidth / 2} width={`calc(100% - ${style.borderWidth}px)`} height={`calc(100% - ${style.borderWidth}px)`} rx={style.radius} fill={style.background} stroke={style.border} strokeWidth={style.borderWidth} />
          {style.edges.slice(1).map((edge, index) => edge.width && edge.width !== style.borderWidth ? (
            <line key={index} x1={index === 0 ? `calc(100% - ${edge.width / 2}px)` : 0} y1={index === 1 ? `calc(100% - ${edge.width / 2}px)` : 0} x2={index === 2 ? edge.width / 2 : '100%'} y2={index === 1 ? `calc(100% - ${edge.width / 2}px)` : '100%'} stroke={edge.color} strokeWidth={edge.width} />
          ) : null)}
          <rect className="vector-field-focus" x={-2} y={-2} width="calc(100% + 4px)" height="calc(100% + 4px)" rx={4} />
        </svg>
      )}
  </>;
}

export function VectorFieldPaint({ paint, style }: { paint: FieldPaint | undefined; style: FieldStyle | undefined }) {
  const id = useId().replaceAll(':', '');
  const clipId = `vector-field-${id}`;
  const selectedId = `${clipId}-selected`;
  return <>
      {paint && style && (
        <svg className="vector-field-paint" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ ...style.text, opacity: style.opacity }}>
          <defs>
            <clipPath id={clipId}><rect {...paint.clip} /></clipPath>
            <clipPath id={selectedId}>{paint.selection.map((rect, index) => <rect key={index} {...rect} />)}</clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {paint.selection.map((rect, index) => <rect key={index} className="vector-field-selection" {...rect} />)}
            {(paint.lines ?? [paint]).map((line, index) => <text key={index} x={line.x} y={line.y} fill={paint.placeholder ? style.placeholder : 'currentColor'} opacity={paint.placeholder ? style.placeholderOpacity : 1} xmlSpace="preserve">{line.text}</text>)}
            {paint.selection.length > 0 && (paint.lines ?? [paint]).map((line, index) => <text key={index} x={line.x} y={line.y} className="vector-field-selected-text" clipPath={`url(#${selectedId})`} xmlSpace="preserve">{line.text}</text>)}
            {paint.caret && <rect key={`${paint.caret.x},${paint.caret.y}`} className="vector-field-caret" x={paint.caret.x} y={paint.caret.y} width={1} height={paint.caret.height} />}
            {paint.composition?.map((rect, index) => <path key={index} className="vector-field-composition" d={`M${rect.x},${rect.y + rect.height}h${rect.width}`} />)}
          </g>
        </svg>
      )}
  </>;
}
