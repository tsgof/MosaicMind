import type { Ref, TextareaHTMLAttributes } from 'react';
import './vectorField.css';
import './vectorFieldLayout.css';

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> };

/** Keep native wrapping, scrollbar, resize, IME and selection in one session. */
export function VectorTextarea({ ref, ...props }: Props) {
  return <span className="vector-field vector-textarea" hidden={props.hidden} dir={props.dir}>
    <textarea {...props} ref={ref} />
  </span>;
}
