// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownPreviewContent } from './MarkdownPreview';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { invoke } from '@tauri-apps/api/core';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const id = crypto.randomUUID(), noteId = crypto.randomUUID();
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });
describe('managed resource preview', () => {
  it('renders an authorized blob image, reports decoder errors, retries, and releases every URL', async () => {
    vi.mocked(invoke).mockResolvedValue({ bytes: [1, 2], mime: 'image/png', name: '测试.png' });
    const create = vi.fn(() => 'blob:owned'), revoke = vi.fn(); vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });
    const ui = render(<MarkdownPreviewContent noteId={noteId} analysis={analyzeMarkdown(`![测试](mosaicmind-resource:${id})`)} />);
    const image = await screen.findByRole('img', { name: '测试' }); expect(invoke).toHaveBeenCalledExactlyOnceWith('read_document_resource', { noteId, id });
    fireEvent.error(image); expect(screen.getByText(/图片解码失败/)).toBeInTheDocument(); expect(screen.getByText(/mosaicmind-resource:/)).toBeInTheDocument(); expect(revoke).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: '重试读取图片' })); await screen.findByRole('img', { name: '测试' }); ui.unmount(); expect(revoke).toHaveBeenCalledTimes(2);
  });
  it('keeps missing resources visible and drops a late resource read after switching documents', async () => {
    let resolve!: (value: unknown) => void;
    vi.mocked(invoke).mockImplementationOnce(() => new Promise(done => { resolve = done; }) as ReturnType<typeof invoke>);
    const create = vi.fn(() => 'blob:late'); vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() });
    const ui = render(<MarkdownPreviewContent noteId={noteId} analysis={analyzeMarkdown(`![late](mosaicmind-resource:${id})`)} />);
    await waitFor(() => expect(invoke).toHaveBeenCalledOnce()); ui.unmount(); await act(async () => { resolve({ bytes: [1], mime: 'image/png', name: 'late' }); }); expect(create).not.toHaveBeenCalled();
    vi.mocked(invoke).mockRejectedValue('关联授权不存在');
    render(<MarkdownPreviewContent noteId={noteId} analysis={analyzeMarkdown(`![missing](mosaicmind-resource:${id})`)} />);
    expect(await screen.findByText(/关联授权不存在/)).toBeInTheDocument(); expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
  it('does not read attachments before an explicit action and reports access failure for the logical ID', async () => {
    vi.mocked(invoke).mockRejectedValue('附件缺失');
    render(<MarkdownPreviewContent noteId={noteId} analysis={analyzeMarkdown(`[附件](mosaicmind-resource:${id})`)} />);
    expect(invoke).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: /另存附件副本/ }));
    expect(await screen.findByText(/附件缺失/)).toHaveTextContent(id); expect(invoke).toHaveBeenCalledExactlyOnceWith('save_document_attachment', { noteId, id });
  });
  it('never resolves relative, remote, file, traversal, foreign storage or unknown logical references', async () => {
    const refs = ['./near.png', '../secret.png', 'https://tracker.invalid/p.png', 'file:///C:/secret.png', `mosaicmind-asset://${id}`, `mosaicmind-resource:${id}?bad`];
    render(<MarkdownPreviewContent noteId={noteId} analysis={analyzeMarkdown(refs.map((uri, i) => `![image${i}](${uri})`).join('\n'))} />);
    expect(invoke).not.toHaveBeenCalled(); expect(screen.queryByRole('img')).not.toBeInTheDocument(); expect(document.querySelectorAll('.md-image-placeholder')).toHaveLength(refs.length);
  });
});
