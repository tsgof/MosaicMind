import type { ButtonHTMLAttributes, ReactElement, Ref } from 'react';
import { paintVectorLabels } from './paintVectorLabels';
import './vector.css';

/** Keep the real button for submit, disabled, keyboard activation and focus. */
export function VectorButton({
  children,
  className = '',
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }): ReactElement {
  return (
    <button {...props} ref={ref} className={`vector-button ${className}`}>
      <svg className="vector-button-paint" aria-hidden="true" focusable="false" width="100%" height="100%">
        <rect className="vector-button-fill" width="100%" height="100%" rx="4" />
      </svg>
      {paintVectorLabels(children, true)}
    </button>
  );
}
