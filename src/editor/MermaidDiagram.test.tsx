// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MermaidDiagram } from './MermaidDiagram';
import { renderMermaidDataUrl } from '../services/mermaidRender';

vi.mock('../services/mermaidRender', () => ({ renderMermaidDataUrl: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('Mermaid preview states', () => {
  it('shows a rendered diagram when generation succeeds', async () => {
    vi.mocked(renderMermaidDataUrl).mockResolvedValue('data:image/svg+xml;base64,PHN2Zy8+');
    render(<MermaidDiagram source="graph LR; A-->B" />);
    expect(await screen.findByRole('img', { name: 'Mermaid 图表' })).toHaveAttribute('src', 'data:image/svg+xml;base64,PHN2Zy8+');
  });
  it('retains the source and reports an accessible error on failure', async () => {
    vi.mocked(renderMermaidDataUrl).mockRejectedValue(new Error('invalid diagram'));
    render(<MermaidDiagram source="invalid" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid diagram');
    expect(screen.getByText('invalid')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '源码' }));
    expect(screen.getByRole('tabpanel', { name: '源码' }).querySelector('code')).toHaveTextContent('invalid');
    expect(screen.queryByRole('button', { name: '放大图表' })).toBeNull();
  });

  it('keeps source selected across a newer render and ignores late results', async () => {
    let finishOld!: (url: string) => void, finishNew!: (url: string) => void;
    vi.mocked(renderMermaidDataUrl).mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishNew = resolve; }));
    const view = render(<MermaidDiagram source="graph LR; A-->B" />);
    const preview = screen.getByRole('tab', { name: '预览' });
    preview.focus();
    fireEvent.keyDown(preview, { key: 'ArrowRight' });
    const source = screen.getByRole('tab', { name: '源码' });
    expect(source).toHaveFocus();
    expect(source).toHaveAttribute('aria-selected', 'true');
    view.rerender(<MermaidDiagram source="graph LR; X-->Y" />);
    expect(screen.getByRole('tabpanel', { name: '源码' }).querySelector('code')).toHaveTextContent('X-->Y');
    await act(async () => finishOld('data:image/svg+xml,old'));
    fireEvent.keyDown(source, { key: 'Home' });
    expect(preview).toHaveFocus();
    expect(screen.queryByRole('img')).toBeNull();
    await act(async () => finishNew('data:image/svg+xml,new'));
    expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/svg+xml,new');
  });
});
