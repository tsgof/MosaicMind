// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BackdropControls } from './BackdropControls';
import { defaultBackdrop } from '../markdownBackdrop';
import { appearanceBackdropImageBudget, defaultAppearance } from '../markdownSettings';

const native = vi.hoisted(() => ({ pick: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));
vi.mock('../pickMarkdownBackdrop', () => ({ pickMarkdownBackdrop: native.pick }));
afterEach(() => { cleanup(); native.pick.mockReset(); });

it('keeps the existing background when the actual native selection is cancelled, with no stuck loading state', async () => {
  let finish!: (file: null) => void;
  native.pick.mockImplementationOnce(() => new Promise<null>(resolve => { finish = resolve; }));
  const change = vi.fn();
  render(<BackdropControls value={{ ...defaultBackdrop, kind: 'image' }} change={change} appearance={defaultAppearance} imageBudget={() => appearanceBackdropImageBudget(defaultAppearance)} changeGlass={vi.fn()} changeEnhancement={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '选择本地图片' }));
  expect(screen.getByRole('button', { name: '正在选择或处理图片…' })).toBeDisabled();
  await act(async () => finish(null));
  expect(screen.getByRole('button', { name: '选择本地图片' })).toBeEnabled();
  expect(change).not.toHaveBeenCalled();
});
it('shows native picker errors and supports the real retry path while ignoring results after unmount', async () => {
  native.pick.mockRejectedValueOnce(Error('系统选图失败')).mockResolvedValueOnce(null);
  const change = vi.fn();
  const ui = render(<BackdropControls value={{ ...defaultBackdrop, kind: 'image' }} change={change} appearance={defaultAppearance} imageBudget={() => appearanceBackdropImageBudget(defaultAppearance)} changeGlass={vi.fn()} changeEnhancement={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '选择本地图片' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('alert')).toHaveTextContent('系统选图失败');
  fireEvent.click(screen.getByRole('button', { name: '重新选择' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  let finish!: (file: File) => void;
  native.pick.mockImplementationOnce(() => new Promise<File>(resolve => { finish = resolve; }));
  await waitFor(() => expect(screen.getByRole('button', { name: '选择本地图片' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '选择本地图片' }));
  ui.unmount();
  await act(async () => finish(new File(['synthetic'], 'synthetic.png', { type: 'image/png' })));
  expect(change).not.toHaveBeenCalled();
});
