// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportPreview, type ExportSnapshot } from './ExportPreview';
import type { ExportOptions } from './exportPlan';
import type { GeneratedExport } from './export';
import { newDocument } from './domain';
const generator = vi.hoisted(() => ({
  calls: [] as {
    options: ExportOptions;
    signal: AbortSignal;
    resolve: (r: GeneratedExport) => void;
    reject: (e: Error) => void;
  }[],
}));
vi.mock('./export', () => ({
  generateExport: vi.fn(
    (_d, _f, _t, options, signal) =>
      new Promise((resolve, reject) => generator.calls.push({ options, signal, resolve, reject })),
  ),
}));
beforeEach(() => {
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });
});
afterEach(() => {
  cleanup();
  generator.calls.length = 0;
  vi.unstubAllGlobals();
});
function result(summary: string): GeneratedExport {
  return {
    artifact: { format: 'pdf', data: [1, 2, 3] },
    previews: ['data:image/png;base64,AA=='],
    summary,
    warnings: [],
  };
}
function snapshot(): ExportSnapshot {
  return {
    document: newDocument(null),
    format: 'pdf',
    selection: [],
    folds: {},
    theme: { text: '#111111', surface: '#ffffff', background: '#eeeeee', border: '#aaaaaa' },
  };
}
describe('actual export preview freshness', () => {
  it('regenerates on scope, paper, orientation and margins and never publishes a stale result', async () => {
    const onExport = vi.fn(),
      onClose = vi.fn();
    render(<ExportPreview snapshot={snapshot()} onExport={onExport} onClose={onClose} />);
    expect(screen.getByRole('button', { name: '使用此结果选择位置' }).getAttribute('disabled')).not.toBeNull();
    fireEvent.change(screen.getByLabelText('PDF 纸张'), { target: { value: 'a3' } });
    expect(generator.calls[0]!.signal.aborted).toBe(true);
    await act(async () => generator.calls[0]!.resolve(result('过期结果')));
    expect(screen.queryByText('过期结果')).toBeNull();
    await act(async () => generator.calls[1]!.resolve(result('新纸张结果')));
    expect(screen.getByText('新纸张结果')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('PDF 方向'), { target: { value: 'portrait' } });
    expect(screen.queryByText('新纸张结果')).toBeNull();
    fireEvent.change(screen.getByLabelText('导出范围'), { target: { value: 'expanded' } });
    fireEvent.change(screen.getByLabelText('PDF 页边距'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('PDF 分页模式'), { target: { value: 'pages' } });
    const latest = generator.calls.at(-1)!;
    expect(latest.options).toMatchObject({
      scope: 'expanded',
      paper: 'a3',
      orientation: 'portrait',
      margin: 20,
      pdfMode: 'pages',
    });
    await act(async () => latest.resolve(result('最终真实结果')));
    fireEvent.click(screen.getByRole('button', { name: '使用此结果选择位置' }));
    expect(onExport.mock.calls[0]![0].artifact.data).toEqual([1, 2, 3]);
    fireEvent.click(screen.getByRole('button', { name: '关闭导出预览' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('cancels unmounted generation and supports retrying a real error', async () => {
    const { unmount } = render(<ExportPreview snapshot={snapshot()} onExport={vi.fn()} onClose={vi.fn()} />);
    await act(async () => generator.calls[0]!.reject(Error('超出预算')));
    expect(screen.getByRole('alert').textContent).toContain('超出预算');
    fireEvent.click(screen.getByRole('button', { name: '重试生成' }));
    await waitFor(() => expect(generator.calls).toHaveLength(2));
    unmount();
    expect(generator.calls[1]!.signal.aborted).toBe(true);
    await act(async () => generator.calls[1]!.resolve(result('不能显示')));
  });
  it('rejects results from a replaced document snapshot and supports zooming the generated page', async () => {
    const onExport = vi.fn(),
      first = snapshot();
    const { rerender } = render(<ExportPreview snapshot={first} onExport={onExport} onClose={vi.fn()} />);
    const second = snapshot();
    rerender(<ExportPreview snapshot={second} onExport={onExport} onClose={vi.fn()} />);
    await act(async () => generator.calls[0]!.resolve(result('旧文档')));
    expect(screen.queryByText('旧文档')).toBeNull();
    expect(screen.getByRole('button', { name: '使用此结果选择位置' }).hasAttribute('disabled')).toBe(true);
    await act(async () => generator.calls[1]!.resolve(result('新文档')));
    const img = screen.getByRole('img') as HTMLImageElement;
    fireEvent.click(screen.getByRole('button', { name: '放大预览' }));
    expect(img.style.width).toBe('200%');
    fireEvent.click(screen.getByRole('button', { name: '使用此结果选择位置' }));
    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({ summary: '新文档' }));
  });
});
