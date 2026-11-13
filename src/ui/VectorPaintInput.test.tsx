// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createRef } from 'react';
import { VectorPaintInput } from './VectorPaintInput';

afterEach(cleanup);

it('keeps native form values and restores uncontrolled color paint after form reset', async () => {
  const ref = createRef<HTMLInputElement>();
  const { container } = render(
    <form aria-label="外观">
      <label>颜色<VectorPaintInput type="color" name="color" defaultValue="#123456" ref={ref} /></label>
    </form>,
  );
  const input = screen.getByLabelText('颜色');
  expect(ref.current).toBe(input);
  fireEvent.input(input, { target: { value: '#abcdef' } });
  expect(container.querySelector('rect')).toHaveAttribute('fill', '#abcdef');
  const form = screen.getByRole('form', { name: '外观' }) as HTMLFormElement;
  expect(new FormData(form).get('color')).toBe('#abcdef');
  await act(async () => { form.reset(); await Promise.resolve(); });
  expect(input).toHaveValue('#123456');
  expect(container.querySelector('rect')).toHaveAttribute('fill', '#123456');
});

it('keeps rejected controlled color changes consistent with the native value', () => {
  const { container, rerender } = render(<VectorPaintInput type="color" aria-label="颜色" value="#123456" onChange={() => {}} />);
  const input = screen.getByLabelText('颜色');
  fireEvent.change(input, { target: { value: '#abcdef' } });
  expect(input).toHaveValue('#123456');
  expect(container.querySelector('rect')).toHaveAttribute('fill', '#123456');
  rerender(<VectorPaintInput type="color" aria-label="颜色" value="#456789" disabled onChange={() => {}} />);
  expect(input).toBeDisabled();
  expect(container.querySelector('rect')).toHaveAttribute('fill', '#456789');
});
