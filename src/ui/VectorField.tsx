import { useId, type InputHTMLAttributes, type Ref } from 'react';
import { useVectorField } from './useVectorField';
import './vectorField.css';
import './vectorFieldLayout.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type?: 'text' | 'search' | 'email' | 'url' | 'tel';
  ref?: Ref<HTMLInputElement>;
};

/** A native editing session with a separate, noninteractive SVG display layer. */
export function VectorField({ ref, ...props }: Props) {
  const { input, mirror, snapshot } = useVectorField(props.className, props.style, `${props.dir}|${props.disabled}|${props.readOnly}|${props.size}`);
  const id = useId().replaceAll(':', '');
  const clipId = `vector-field-${id}`;
  const selectedId = `${clipId}-selected`;
  const paint = snapshot?.paint;
  const style = snapshot?.style;
  return (
    <span className="vector-field" hidden={props.hidden} dir={props.dir} data-ready={paint?.ready || undefined}>
      {style && (
        <svg className="vector-field-frame" width="100%" height="100%" aria-hidden="true" focusable="false">
          <rect x={style.borderWidth / 2} y={style.borderWidth / 2} width={`calc(100% - ${style.borderWidth}px)`} height={`calc(100% - ${style.borderWidth}px)`} rx={style.radius} fill={style.background} stroke={style.border} strokeWidth={style.borderWidth} />
          {style.edges.slice(1).map((edge, index) => edge.width && edge.width !== style.borderWidth ? (
            <line key={index} x1={index === 0 ? `calc(100% - ${edge.width / 2}px)` : 0} y1={index === 1 ? `calc(100% - ${edge.width / 2}px)` : 0} x2={index === 2 ? edge.width / 2 : '100%'} y2={index === 1 ? `calc(100% - ${edge.width / 2}px)` : '100%'} stroke={edge.color} strokeWidth={edge.width} />
          ) : null)}
        </svg>
      )}
      <input {...props} ref={(node) => {
        input.current = node;
        if (typeof ref === 'function') return ref(node);
        if (ref) ref.current = node;
      }} />
      <span ref={mirror} className="vector-field-mirror" aria-hidden="true" />
      {paint && style && (
        <svg className="vector-field-paint" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ ...style.text, opacity: style.opacity }}>
          <defs>
            <clipPath id={clipId}><rect {...paint.clip} /></clipPath>
            <clipPath id={selectedId}>{paint.selection.map((rect, index) => <rect key={index} {...rect} />)}</clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {paint.selection.map((rect, index) => <rect key={index} className="vector-field-selection" {...rect} />)}
            <text x={paint.x} y={paint.y} fill={paint.placeholder ? style.placeholder : 'currentColor'} opacity={paint.placeholder ? style.placeholderOpacity : 1} xmlSpace="preserve">{paint.text}</text>
            {paint.selection.length > 0 && <text x={paint.x} y={paint.y} className="vector-field-selected-text" clipPath={`url(#${selectedId})`} xmlSpace="preserve">{paint.text}</text>}
          </g>
        </svg>
      )}
    </span>
  );
}
