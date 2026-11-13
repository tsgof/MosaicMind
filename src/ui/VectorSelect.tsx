import { useCallback, useLayoutEffect, useRef, useState, type Ref, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { observeVectorLayout } from './vectorLayoutObservers';
import { VectorText } from './VectorText';
import './vectorLayout.css';

type Props = SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> };

/** The native select owns keyboard/typeahead, options, form submission and focus. */
export function VectorSelect({ children, ref, onChange, ...props }: Props) {
  const input = useRef<HTMLSelectElement>(null);
  const [label, setLabel] = useState('');
  const [paintStyle, setPaintStyle] = useState({ font: '', padding: '' });
  const readLabel = useCallback(() => {
    const node = input.current;
    if (!node) return;
    setLabel(node.selectedOptions[0]?.label ?? '');
  }, []);
  const readStyle = useCallback(() => {
    const node = input.current;
    if (!node) return;
    const style = getComputedStyle(node);
    const font = style.font;
    const padding = `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`;
    setPaintStyle(previous => previous.font === font && previous.padding === padding ? previous : { font, padding });
  }, []);
  useLayoutEffect(readLabel, [readLabel, props.value, props.defaultValue, children]);
  useLayoutEffect(readStyle, [readStyle, props.className, props.style]);
  useLayoutEffect(() => {
    const unobserve = observeVectorLayout(readStyle);
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(readStyle);
    if (input.current) resize?.observe(input.current);
    return () => { unobserve(); resize?.disconnect(); };
  }, [readStyle]);
  return (
    <span className="vector-select" data-disabled={props.disabled || undefined}>
      <svg className="vector-select-surface" width="100%" height="100%" aria-hidden="true" focusable="false">
        <rect x=".5" y=".5" width="calc(100% - 1px)" height="calc(100% - 1px)" rx="4" />
      </svg>
      <select
        {...props}
        ref={(node) => {
          input.current = node;
          if (typeof ref === 'function') return ref(node);
          if (ref) ref.current = node;
        }}
        onChange={(event) => {
          onChange?.(event);
          readLabel();
        }}
      >
        {children}
      </select>
      <span className="vector-select-value" aria-hidden="true" style={paintStyle}>
        <VectorText>{label}</VectorText>
      </span>
      <ChevronDown className="vector-select-arrow" size={14} aria-hidden="true" />
    </span>
  );
}
