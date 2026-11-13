// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createRef, useState } from 'react';
import { VectorField } from './VectorField';

afterEach(cleanup);

it('keeps the same native control, selection and form value through parent updates', () => {
  const ref = createRef<HTMLInputElement>();
  function Form() {
    const [value, setValue] = useState('原值');
    const [other, setOther] = useState(false);
    return <form aria-label="命名"><label>名称<VectorField ref={ref} name="title" value={value} onChange={event => setValue(event.target.value)} /></label><button type="button" onClick={() => setOther(!other)}>{String(other)}</button></form>;
  }
  render(<Form />);
  const input = screen.getByRole('textbox', { name: '名称' }) as HTMLInputElement;
  fireEvent.change(input, { target: { value: '中文🙂 输入' } });
  expect(input).toHaveValue('中文🙂 输入');
  act(() => { input.focus(); input.setSelectionRange(1, 3); });
  fireEvent.click(screen.getByRole('button'));
  expect(ref.current).toBe(input);
  expect(input.selectionStart).toBe(1);
  expect(input.selectionEnd).toBe(3);
  expect(new FormData(screen.getByRole('form') as HTMLFormElement).get('title')).toBe('中文🙂 输入');
});

it('leaves native form reset, rejected controlled edits and hidden state intact', () => {
  const { rerender } = render(<form><VectorField aria-label="原生名称" defaultValue="默认" /><VectorField aria-label="锁定" value="固定" onChange={() => {}} /></form>);
  const input = screen.getByRole('textbox', { name: '原生名称' }) as HTMLInputElement;
  fireEvent.input(input, { target: { value: '临时' } });
  expect(input).toHaveValue('临时');
  act(() => input.form!.reset());
  expect(input).toHaveValue('默认');
  fireEvent.change(screen.getByRole('textbox', { name: '锁定' }), { target: { value: '拒绝修改' } });
  expect(screen.getByRole('textbox', { name: '锁定' })).toHaveValue('固定');
  rerender(<VectorField aria-label="隐藏" defaultValue="隐藏值" hidden />);
  expect(screen.queryByRole('textbox')).toBeNull();
});
