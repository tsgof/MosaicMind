import type { Ref, SelectHTMLAttributes } from 'react';
import './vectorLayout.css';
type Props = SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> };
/** One native select owns its visible label, keyboard, options and form value. */
export function VectorSelect({ children, ref, ...props }: Props) {
  return <span className="vector-select" hidden={props.hidden}><select {...props} ref={ref}>{children}</select></span>;
}
