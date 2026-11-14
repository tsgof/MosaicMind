import type { ButtonHTMLAttributes, ReactElement, Ref } from 'react';
import './vector.css';
/** Native button semantics and CSS share the existing theme and state rules. */
export function VectorButton({children,className='',ref,...props}: ButtonHTMLAttributes<HTMLButtonElement> & {ref?:Ref<HTMLButtonElement>}): ReactElement {
  return <button {...props} ref={ref} className={`vector-button ${className}`}>{children}</button>;
}
