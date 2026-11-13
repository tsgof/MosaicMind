import { type InputHTMLAttributes, type Ref } from 'react';
import { VectorFieldFrame, VectorFieldPaint } from './VectorFieldPaint';
import { useVectorField } from './useVectorField';
import './vectorField.css';
import './vectorFieldLayout.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type?: 'text' | 'search' | 'email' | 'url' | 'tel' | 'password' | 'number';
  ref?: Ref<HTMLInputElement>;
};

/** A native editing session with a separate, noninteractive SVG display layer. */
export function VectorField({ ref, ...props }: Props) {
  const { input, mirror, snapshot } = useVectorField(props.className, props.style, `${props.dir}|${props.disabled}|${props.readOnly}|${props.size}|${props.type}`);
  const paint = snapshot?.paint;
  const style = snapshot?.style;
  return (
    <span className="vector-field" hidden={props.hidden} dir={props.dir} data-ready={paint?.ready || undefined} data-kind={props.type}>
      <VectorFieldFrame style={style} />
      <input {...props} ref={(node) => {
        input.current = node;
        if (typeof ref === 'function') return ref(node);
        if (ref) ref.current = node;
      }} />
      <span ref={mirror} className="vector-field-mirror" aria-hidden="true" />
      {props.type === 'number' && <svg className="vector-field-stepper" width="16" height="100%" aria-hidden="true" focusable="false" viewBox="0 0 16 32" preserveAspectRatio="none"><path d="M5 12 8 8 11 12M5 20 8 24 11 20" fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>}
      <VectorFieldPaint paint={paint} style={style} />
    </span>
  );
}
