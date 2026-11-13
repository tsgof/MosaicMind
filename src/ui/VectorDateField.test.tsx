// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VectorDateField } from './VectorDateField';
afterEach(cleanup);

describe('SVG date text session', () => {
  it('keeps incomplete text while the canonical date is empty and rejects invalid Gregorian dates', () => {
    const changes = vi.fn();
    function Form() { const [date, setDate] = useState('2024-02-29'); return <form aria-label="dates"><VectorDateField aria-label="Date" name="day" value={date} onChange={event => { changes(event.target.value); setDate(event.target.value); }} /></form>; }
    render(<Form />);
    const input = screen.getByRole('textbox', { name: 'Date' });
    fireEvent.change(input, { target: { value: '2024--29' } });
    expect(input).toHaveValue('2024--29'); expect(input).toBeInvalid();
    expect(changes).toHaveBeenLastCalledWith('');
    expect(new FormData(screen.getByRole('form', { name: 'dates' }) as HTMLFormElement).get('day')).toBe('');
    fireEvent.change(input, { target: { value: '2023-02-29' } });
    expect(input).toHaveValue('2023-02-29'); expect(input).toBeInvalid();
    fireEvent.change(input, { target: { value: '2024-02-29' } });
    expect(input).toBeValid(); expect(changes).toHaveBeenLastCalledWith('2024-02-29');
    expect(new FormData(screen.getByRole('form', { name: 'dates' }) as HTMLFormElement).get('day')).toBe('2024-02-29');
    expect(screen.getByRole('textbox', { name: 'Date' })).toBe(input);
  });
  it('honors native bounds, reset and the original canonical handler once per edit', async () => {
    const change = vi.fn();
    render(<form aria-label="dates"><VectorDateField aria-label="Date" name="day" defaultValue="2024-02-29" min="2024-01-01" max="2028-12-31" onChange={event => change(event.target.value)} /></form>);
    const input = screen.getByRole('textbox', { name: 'Date' });
    fireEvent.change(input, { target: { value: '2029-01-01' } });
    expect(input).toBeInvalid();expect(change).toHaveBeenCalledTimes(1);expect(change).toHaveBeenLastCalledWith('2029-01-01');
    (screen.getByRole('form', { name: 'dates' }) as HTMLFormElement).reset();
    await waitFor(() => expect(input).toHaveValue('2024-02-29'));
    expect(input).toBeValid();
  });
  it('steps the selected year with leap-day correction and honors read-only/disabled form semantics', async () => {
    function Form() { const [day,setDay]=useState('2024-02-29');return <form aria-label="dates"><VectorDateField aria-label="Date" name="day" value={day} onChange={event=>setDay(event.target.value)} /><VectorDateField aria-label="Locked" name="locked" value="2024-02-29" readOnly /><VectorDateField aria-label="Disabled" name="disabled" value="2024-02-29" disabled /></form>; }
    render(<Form />);
    const input=screen.getByRole('textbox',{name:'Date'}) as HTMLInputElement;
    input.setSelectionRange(0,4);fireEvent.keyDown(input,{key:'ArrowUp'});
    await waitFor(()=>expect(input).toHaveValue('2025-02-28'));
    expect(input).toBeValid();
    const locked=screen.getByRole('textbox',{name:'Locked'}) as HTMLInputElement;
    locked.setSelectionRange(0,4);fireEvent.keyDown(locked,{key:'ArrowUp'});expect(locked).toHaveValue('2024-02-29');
    expect(screen.getByRole('button',{name:'Locked：打开日历'})).toBeDisabled();
    const data=new FormData(screen.getByRole('form',{name:'dates'}) as HTMLFormElement);
    expect(data.get('day')).toBe('2025-02-28');expect(data.get('locked')).toBe('2024-02-29');expect(data.has('disabled')).toBe(false);
  });
});
