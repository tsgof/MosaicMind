// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { VectorDateField } from './VectorDateField';

afterEach(cleanup);

it('uses native canonical values, Gregorian validation, bounds and the original change handler', () => {
  const change = vi.fn();
  const ref = createRef<HTMLInputElement>();
  function Form() {
    const [day, setDay] = useState('2024-02-29');
    return <form aria-label="日期"><VectorDateField ref={ref} aria-label="Date" name="day" value={day} min="2024-01-01" max="2028-12-31" required onChange={event => { change(event.target.value); setDay(event.target.value); }} /></form>;
  }
  render(<Form />);
  const input = screen.getByLabelText('Date') as HTMLInputElement;
  expect(input.type).toBe('date');
  expect(input.value).toBe('2024-02-29');
  fireEvent.change(input, { target: { value: '2029-01-01' } });
  expect(input).toBeInvalid();
  expect(change).toHaveBeenCalledExactlyOnceWith('2029-01-01');
  fireEvent.change(input, { target: { value: '2023-02-29' } });
  expect(input.value).toBe('');
  expect(input).toBeInvalid();
  expect(ref.current).toBe(input);
  expect(new FormData(screen.getByRole('form') as HTMLFormElement).get('day')).toBe('');
});

it('retains native reset, disabled, read-only and ref semantics without a second session', () => {
  render(<form aria-label="日期"><VectorDateField aria-label="Date" name="day" defaultValue="2024-02-29" /><VectorDateField aria-label="Locked" name="locked" value="2024-02-29" readOnly /><VectorDateField aria-label="Disabled" name="disabled" value="2024-02-29" disabled /></form>);
  const input = screen.getByLabelText('Date') as HTMLInputElement;
  fireEvent.change(input, { target: { value: '2028-12-31' } });
  const form = screen.getByRole('form') as HTMLFormElement;
  form.reset();
  expect(input.value).toBe('2024-02-29');
  expect((screen.getByLabelText('Locked') as HTMLInputElement).readOnly).toBe(true);
  expect(screen.getByLabelText('Disabled')).toBeDisabled();
  const data = new FormData(form);
  expect(data.get('locked')).toBe('2024-02-29');
  expect(data.has('disabled')).toBe(false);
});
