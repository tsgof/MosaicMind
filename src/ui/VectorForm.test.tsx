// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createRef, useState } from 'react';
import { VectorField } from './VectorField';
import { VectorTextarea } from './VectorTextarea';

afterEach(cleanup);

it('keeps passwords native and copies only masks into the display channel', () => {
  const secret = 'synthetic-secret-中文🙂';
  const { container, rerender } = render(<VectorField aria-label="密钥" type="password" value={secret} readOnly />);
  const native = screen.getByLabelText('密钥') as HTMLInputElement;
  expect(native.type).toBe('password');
  expect(native.value).toBe(secret);
  expect(container.querySelector('.vector-field-paint')?.textContent).toBe('•'.repeat(secret.length));
  expect(container.querySelector('.vector-field-mirror')?.textContent).not.toContain(secret);
  rerender(<VectorField aria-label="密钥" type="password" value="different-same-length" readOnly />);
  expect(container.querySelector('.vector-field-paint')?.textContent).toBe('•'.repeat(21));
});

it('preserves multiline input identity, selection, form value and composition handlers', () => {
  const ref = createRef<HTMLTextAreaElement>();
  const compositions: string[] = [];
  function Form() {
    const [value, setValue] = useState('第一行\n第二行');
    const [other, setOther] = useState(0);
    return <form aria-label="备注表单"><label>备注<VectorTextarea ref={ref} name="note" value={value} maxLength={65536} onChange={e => setValue(e.target.value)} onCompositionStart={() => compositions.push('start')} onCompositionEnd={() => compositions.push('end')} /></label><button type="button" onClick={() => setOther(other + 1)}>{other}</button></form>;
  }
  render(<Form />);
  const input = screen.getByRole('textbox', { name: '备注' }) as HTMLTextAreaElement;
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: '中文🙂\n新的第二行' } });
  fireEvent.compositionEnd(input);
  act(() => { input.focus(); input.setSelectionRange(1, 5); });
  fireEvent.click(screen.getByRole('button'));
  expect(ref.current).toBe(input);
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 5]);
  expect(compositions).toEqual(['start', 'end']);
  expect(new FormData(screen.getByRole('form') as HTMLFormElement).get('note')).toBe('中文🙂\n新的第二行');
  expect(input.maxLength).toBe(65536);
});
