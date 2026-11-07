// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
  });
});
