import { type InputHTMLAttributes, type Ref } from 'react';
import './vectorField.css';
import './vectorFieldLayout.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type?: 'text' | 'search' | 'email' | 'url' | 'tel' | 'password' | 'number' | 'date';
  ref?: Ref<HTMLInputElement>;
};

/** Shared field layout; the native input owns all drawing and editing. */
export function VectorField({ ref, ...props }: Props) {
  return (
    <span className="vector-field" hidden={props.hidden} dir={props.dir}>
      <input {...props} ref={ref} />
    </span>
  );
}
