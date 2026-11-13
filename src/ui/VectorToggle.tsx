import type { InputHTMLAttributes, Ref } from 'react';
import './vector.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type: 'checkbox' | 'radio';
  ref?: Ref<HTMLInputElement>;
};

/** SVG paints the control; the actual input retains labels, checked state and events. */
export function VectorToggle({ ref, ...props }: Props) {
  return (
    <span className="vector-toggle" data-kind={props.type}>
      <input {...props} ref={ref} />
      <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
        {props.type === 'radio' ? (
          <>
            <circle className="vector-toggle-box" cx="10" cy="10" r="8" />
            <circle className="vector-toggle-mark" cx="10" cy="10" r="4" />
          </>
        ) : (
          <>
            <rect className="vector-toggle-box" x="2" y="2" width="16" height="16" rx="3" />
            <path className="vector-toggle-mark" d="m5 10 3 3 7-7" />
            <path className="vector-toggle-mixed" d="M5 10h10" />
          </>
        )}
      </svg>
    </span>
  );
}
