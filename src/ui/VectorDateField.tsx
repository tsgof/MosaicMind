import { useLayoutEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';
import { VectorField } from './VectorField';
import { VectorButton } from './VectorButton';
import { dateSegment, stepDateSegment } from './vectorDateSession';
import './vectorDateSession.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { ref?: Ref<HTMLInputElement> };

/** ISO text session; the native date oracle retains form/validation/calendar
 * semantics and emits the original canonical change handler exactly once. */
export function VectorDateField({ ref, value, defaultValue, onChange, onKeyDown, onFocus, name, form, ...props }: Props) {
  const initial = String(value ?? defaultValue ?? '');
  const [raw, setRaw] = useState(initial);
  const text = useRef<HTMLInputElement>(null), native = useRef<HTMLInputElement>(null);
  const published = useRef(initial);
  const validate = (draft: string) => {
    const input = text.current, oracle = native.current;
    if (!input || !oracle) return;
    const partial = draft !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(draft) || !oracle.value);
    input.setCustomValidity(partial ? '请输入完整有效日期（YYYY-MM-DD）。' : oracle.validationMessage);
  };
  useLayoutEffect(() => {
    const next = value === undefined ? undefined : String(value);
    if (next !== undefined && next !== published.current) { published.current = next; setRaw(next); }
    validate(raw);
  }, [value, raw, props.min, props.max, props.step, props.required]);
  useLayoutEffect(() => {
    const field = text.current, owner = field?.form;
    if (!owner) return;
    let frame = 0;
    const reset = () => { frame = requestAnimationFrame(() => { const next = String(value ?? defaultValue ?? ''); published.current = next; setRaw(next); }); };
    owner.addEventListener('reset', reset);
    return () => { owner.removeEventListener('reset', reset); cancelAnimationFrame(frame); };
  }, [value, defaultValue]);
  const publish = (draft: string) => {
    setRaw(draft);
    const oracle = native.current;
    if (!oracle) return;
    const candidate = /^\d{4}-\d{2}-\d{2}$/.test(draft) ? draft : '';
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(oracle, candidate);
    published.current = oracle.value;
    oracle.dispatchEvent(new Event('input', { bubbles: true }));
    validate(draft);
  };
  return <span className="vector-date-session" hidden={props.hidden}>
    <VectorField {...props} form={form} type="text" ref={node => {
      text.current = node;
      if (typeof ref === 'function') return ref(node);
      if (ref) ref.current = node;
    }} value={raw} placeholder={props.placeholder ?? 'YYYY-MM-DD'} onChange={event => publish(event.target.value)} onFocus={onFocus} onKeyDown={event => {
      onKeyDown?.(event);
      if (event.defaultPrevented || event.nativeEvent.isComposing || props.disabled || props.readOnly || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const input = event.currentTarget, part = dateSegment(input.value, input.selectionStart ?? 0);
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const next = stepDateSegment(input.value, part.index, event.key === 'ArrowUp' ? 1 : -1); publish(next);
        requestAnimationFrame(() => { if (!input.isConnected) return; const nextPart = dateSegment(next, part.start); input.setSelectionRange(nextPart.start, nextPart.end); input.dispatchEvent(new Event('select')); });
      } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && input.selectionStart !== input.selectionEnd) {
        event.preventDefault(); const index = Math.max(0, Math.min(2, part.index + (event.key === 'ArrowRight' ? 1 : -1)));
        const start = input.value.split('-').slice(0, index).reduce((sum, item) => sum + item.length + 1, 0), nextPart = dateSegment(input.value, start);
        input.setSelectionRange(nextPart.start, nextPart.end); input.dispatchEvent(new Event('select'));
      }
    }} />
    <input ref={native} type="date" className="vector-date-oracle" tabIndex={-1} aria-hidden="true" name={name} form={form} required={props.required} disabled={props.disabled} readOnly={props.readOnly} min={props.min} max={props.max} step={props.step} value={value === undefined ? undefined : value} defaultValue={value === undefined ? defaultValue : undefined} onInvalid={event => { event.preventDefault(); text.current?.focus(); }} onChange={event => {
      published.current = event.target.value;
      if (event.nativeEvent.isTrusted || event.nativeEvent.type === 'change') setRaw(event.target.value);
      onChange?.(event);
    }} />
    <VectorButton type="button" className="vector-date-picker" aria-label={`${props['aria-label'] ?? '日期'}：打开日历`} disabled={props.disabled || props.readOnly} onClick={() => native.current?.showPicker()}><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" /><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2" fill="none" stroke="currentColor" /></svg></VectorButton>
  </span>;
}
