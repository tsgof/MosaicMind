import { useLayoutEffect, type ButtonHTMLAttributes, type ReactElement, type Ref } from 'react';
import { useButtonVectorFrame } from './useButtonVectorFrame';
import { paintVectorLabels } from './paintVectorLabels';
import './vector.css';

/** Keep the real button for submit, disabled, keyboard activation and focus. */
export function VectorButton({
  children,
  className = '',
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }): ReactElement {
  const button = useButtonVectorFrame();
  useLayoutEffect(() => {
    if (typeof ref === 'function') {
      const cleanup = ref(button.current);
      return () => {
        if (typeof cleanup === 'function') cleanup();
        else ref(null);
      };
    }
    if (ref) {
      ref.current = button.current;
      return () => {
        ref.current = null;
      };
    }
  }, [ref, button]);
  return (
    <button {...props} ref={button} className={`vector-button ${className}`}>
      <svg className="vector-button-paint" aria-hidden="true" focusable="false" width="100%" height="100%">
        <rect className="vector-button-fill" width="100%" height="100%" rx="4" />
      </svg>
      {paintVectorLabels(children, true)}
    </button>
  );
}
