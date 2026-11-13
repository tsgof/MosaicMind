import { useCallback, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';
import './vectorPaintInput.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type: 'range' | 'color';
  ref?: Ref<HTMLInputElement>;
};

/** Native inputs own interaction, constraints and form state; SVG owns their visible paint. */
export function VectorPaintInput({ ref, onChange, onInput, ...props }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const readValue = useCallback(() => {
    if (input.current) setValue(input.current.value);
  }, []);
  // Read the sanitized native value (including default range midpoint and step constraints).
  useLayoutEffect(readValue);
  useLayoutEffect(() => {
    const form = input.current?.form;
    const reset = () => queueMicrotask(readValue);
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [readValue, props.form]);
  const min = Number.isFinite(Number(props.min)) ? Number(props.min) : 0;
  const max = props.max !== undefined && Number.isFinite(Number(props.max)) ? Number(props.max) : 100;
  const ratio = max > min ? Math.max(0, Math.min(1, (Number(value) - min) / (max - min))) : 0;
  return (
    <span className="vector-paint-input" data-kind={props.type}>
      <input
        {...props}
        ref={(node) => {
          input.current = node;
          if (typeof ref === 'function') return ref(node);
          if (ref) ref.current = node;
        }}
        onInput={(event) => { onInput?.(event); readValue(); }}
        onChange={(event) => { onChange?.(event); readValue(); }}
      />
      <svg className="vector-input-paint" width="100%" height="100%" aria-hidden="true" focusable="false">
        {props.type === 'color' ? (
          <rect className="vector-color-swatch" x="2" y="2" width="calc(100% - 4px)" height="calc(100% - 4px)" rx="3" fill={value || '#000000'} />
        ) : (
          <svg width="100%" height="24" y="50%" overflow="visible" style={{ transform: 'translateY(-12px)' }}>
            <rect className="vector-range-track" x="8" y="10" width="calc(100% - 16px)" height="4" rx="2" />
            <rect className="vector-range-fill" x="8" y="10" width={`calc(${ratio * 100}% - ${ratio * 16}px)`} height="4" rx="2" />
            <svg x={`${ratio * 100}%`} width="16" height="24" overflow="visible">
              <circle className="vector-range-thumb" cx={8 - ratio * 16} cy="12" r="7" />
            </svg>
          </svg>
        )}
      </svg>
    </span>
  );
}
