import type { Ref, TextareaHTMLAttributes } from 'react';
import { VectorFieldFrame, VectorFieldPaint } from './VectorFieldPaint';
import { useVectorField } from './useVectorField';
import './vectorField.css';
import './vectorFieldLayout.css';

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> };

/** Native form editing and IME remain authoritative; SVG only paints visible lines. */
export function VectorTextarea({ ref, ...props }: Props) {
  const { input, mirror, snapshot } = useVectorField<HTMLTextAreaElement>(props.className, props.style, `${props.dir}|${props.disabled}|${props.readOnly}|${props.rows}|${props.cols}|${props.wrap}`);
  return <span className="vector-field vector-textarea" hidden={props.hidden} dir={props.dir} data-ready={snapshot?.paint.ready || undefined}>
    <VectorFieldFrame style={snapshot?.style} />
    <textarea {...props} ref={node => {
      input.current = node;
      if (typeof ref === 'function') return ref(node);
      if (ref) ref.current = node;
    }} />
    <span ref={mirror} className="vector-field-mirror" aria-hidden="true" />
    <VectorFieldPaint paint={snapshot?.paint} style={snapshot?.style} />
  </span>;
}
