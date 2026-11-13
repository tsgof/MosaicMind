// @vitest-environment jsdom
import { deferredAnalyzer,show,workspace } from './MarkdownPreview.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { act,fireEvent,render,screen,waitFor } from '@testing-library/react';

import { describe,expect,it,vi } from 'vitest';

import type { Root } from 'hast';

import { analyzeMarkdown,sanitizePreviewTree,type MarkdownParseResult } from '../services/markdownPipeline';

import { createMarkdownAnalyzer } from '../services/markdownPreviewClient';

import { MarkdownPreview,MarkdownPreviewContent } from './MarkdownPreview';

import { markdownContent } from '../domain/noteContent';

import { markdownSources } from '../test/fixtures/noteFidelity';

describe('preview safety boundaries', () => {

  it.each(['javascript:alert%281%29', 'JaVaScRiPt:evil', 'file:///C:/secret', 'ipc://invoke', 'data:text/html,evil', 'vbscript:evil', '//example.com/a', '../secret', '/etc/passwd', 'C:/Windows/secret', '#heading'])('never activates forbidden link %s', url => {
    const { container, openLink } = show(`[blocked](${url})`);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[href], [src]')).toHaveLength(0);
    fireEvent.click(screen.getByText(/blocked/)); expect(openLink).not.toHaveBeenCalled();
  });

  it('shows scripts, events, iframe and dangerous SVG as text without active DOM', () => {
    const raw = '<script>window.pwned=1</script>\n<iframe src="https://evil.test"></iframe>\n<svg onload="evil()"><foreignObject><img src=x onerror="evil()"></foreignObject></svg>';
    const { container } = show(raw);
    expect(container.textContent).toBe(raw);
    expect(container.querySelectorAll('script, iframe, svg, img, [onload], [onerror]')).toHaveLength(0);
  });

  it.each(['https://remote.invalid/pixel.png', 'http://remote.invalid/pixel.svg', 'file:///C:/secret.png', 'C:/secret.png', '/etc/passwd', '../../secret.png', 'ipc://asset', 'data:image/svg+xml,evil'])('images are inert placeholders: %s', address => {
    const { container } = show(`![图片](${address})`);
    expect(container.querySelector('.md-image-placeholder')).toHaveTextContent(address);
    expect(container.querySelectorAll('img, svg, [src], [href], [style]')).toHaveLength(0);
  });

  it('also blocks reference images and preserves the resolved address', () => {
    const { container } = show('![ref][pic]\n\n[pic]: https://remote.invalid/ref.png\n');
    expect(container.querySelector('.md-image-placeholder')).toHaveTextContent('https://remote.invalid/ref.png');
    expect(container.querySelectorAll('img, [src]')).toHaveLength(0);
  });

  it('cleans nodes/properties after highlighting and the React renderer applies its own whitelist', () => {
    const attack: Root = { type: 'root', children: [
      { type: 'element', tagName: 'span', properties: { className: ['hljs-keyword', 'evil'], onClick: 'evil()', style: 'background:url(https://evil.test)', id: '__TAURI_INTERNALS__' }, children: [{ type: 'text', value: 'safe' }] },
      ...['script', 'iframe', 'svg', 'img'].map(tagName => ({ type: 'element' as const, tagName, properties: { src: 'https://evil.test', onLoad: 'evil()' }, children: [] })),
    ] };
    const tree = sanitizePreviewTree(attack);
    const { container, rerender } = render(<MarkdownPreviewContent analysis={{ ast: analyzeMarkdown('').ast, tree }} />);
    expect(container.querySelector('span')).toHaveClass('hljs-keyword');
    expect(container.querySelectorAll('.evil, [id], [style], [onclick], script, iframe, svg, img')).toHaveLength(0);
    rerender(<MarkdownPreviewContent analysis={{ ast: analyzeMarkdown('').ast, tree: attack }} />);
    expect(container.querySelectorAll('.evil, [id], [style], [onclick], script, iframe, svg, img')).toHaveLength(0);
  });

  it.each(markdownSources)('analysis leaves full source, text format and original whitespace unchanged: %j', source => {
    const content = { ...markdownContent(source), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
    const before = structuredClone(content);
    show(content.source);
    expect(content).toEqual(before);
    expect(content.source).toBe(source);
  });
});

describe('draft version scheduling and failure isolation', () => {

  it('invalidates the pre-decode guard immediately on edit and unmount, before the next debounce', async () => {
    const { requests } = deferredAnalyzer();
    const { store } = await workspace();
    const { unmount } = render(<MarkdownPreview store={store} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]!.isCurrent?.()).toBe(true);
    act(() => store.getState().edit({ ...store.getState().draft!, content: markdownContent('# changed') }));
    expect(requests).toHaveLength(1);
    expect(requests[0]!.isCurrent?.()).toBe(false);
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]!.isCurrent?.()).toBe(true);
    unmount(); expect(requests[1]!.isCurrent?.()).toBe(false);
    store.getState().dispose();
  });

  it('keeps the same bounded analyzer and derived results while hidden live mode skips the complete preview DOM', async () => {
    const { requests, resolve } = deferredAnalyzer();
    const { store } = await workspace(); const receive = vi.fn();
    const { rerender, container } = render(<MarkdownPreview store={store} onAnalysis={receive} renderContent={false} />);
    await waitFor(() => expect(requests).toHaveLength(1)); await act(async () => resolve(0));
    expect(receive.mock.calls.at(-1)?.[0]).toMatchObject({ noteId: 'note-one', localVersion: 0 });
    expect(container.querySelector('.markdown-preview-body')).toBeNull();
    rerender(<MarkdownPreview store={store} onAnalysis={receive} renderContent />);
    expect(screen.getByRole('heading', { name: 'initial' })).toBeInTheDocument();
    expect(createMarkdownAnalyzer).toHaveBeenCalledTimes(1); expect(requests).toHaveLength(1);
    store.getState().dispose();
  });

  it('retains the previous preview DOM while a new draft is waiting for its Worker result', async () => {
    const { requests, resolve } = deferredAnalyzer();
    const { store } = await workspace(); render(<MarkdownPreview store={store} />);
    await waitFor(() => expect(requests).toHaveLength(1)); await act(async () => resolve(0));
    const heading = screen.getByRole('heading', { name: 'initial' });
    act(() => store.getState().edit({ ...store.getState().draft!, content: markdownContent('# changed') }));
    expect(screen.getByRole('heading', { name: 'initial' })).toBe(heading);
    await waitFor(() => expect(requests).toHaveLength(2)); await act(async () => resolve(1));
    expect(screen.getByRole('heading', { name: 'changed' })).toBeInTheDocument(); store.getState().dispose();
  });

  it('contains React preview rendering failures and still saves the complete source', async () => {
    const logging = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { requests } = deferredAnalyzer();
    const { store, save } = await workspace();
    try {
      render(<MarkdownPreview store={store} />);
      await waitFor(() => expect(requests).toHaveLength(1));
      const broken = { ...analyzeMarkdown(''), tree: { type: 'root', children: [{ type: 'text', value: { broken: true } }] } } as unknown as MarkdownParseResult['analysis'];
      await act(async () => requests[0]!.resolve({ ...requests[0]!.request, analysis: broken }));
      expect(screen.getByRole('alert')).toHaveTextContent('预览显示失败');
      act(() => store.getState().edit({ ...store.getState().draft!, content: markdownContent(markdownSources[0]) }));
      await waitFor(() => expect(store.getState().saveStatus).toBe('saved'));
      expect(store.getState().editorInvalid).toBe(false);
      expect(save.mock.calls[0]?.[1].content).toEqual(markdownContent(markdownSources[0]));
    } finally { store.getState().dispose(); logging.mockRestore(); }
  });

  it('drops stale success and stale errors after continuous input, including before the next debounce fires', async () => {
    const { requests, resolve } = deferredAnalyzer();
    const { store } = await workspace();
    render(<MarkdownPreview store={store} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => store.getState().edit({ ...store.getState().draft!, content: markdownContent('# second') }));
    await act(async () => resolve(0));
    expect(screen.queryByRole('heading', { name: 'initial' })).not.toBeInTheDocument();
    await waitFor(() => expect(requests).toHaveLength(2));
    act(() => store.getState().edit({ ...store.getState().draft!, content: markdownContent('# latest') }));
    await waitFor(() => expect(requests).toHaveLength(3));
    await act(async () => resolve(2));
    expect(screen.getByRole('heading', { name: 'latest' })).toBeInTheDocument();
    await act(async () => requests[1]!.reject(new Error('stale failure')));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'latest' })).toBeInTheDocument();
    store.getState().dispose();
  });

  it('rejects results from another document and versions that do not match the request', async () => {
    const { requests, resolve } = deferredAnalyzer();
    const { store } = await workspace();
    render(<MarkdownPreview store={store} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    const { store: next } = await workspace('# another', 'note-two');
    act(() => store.setState({ session: next.getState().session, draft: next.getState().draft }));
    await waitFor(() => expect(requests).toHaveLength(2));
    await act(async () => resolve(0));
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    await act(async () => requests[1]!.resolve({ noteId: 'wrong-document', localVersion: 999, analysis: analyzeMarkdown('# wrong') }));
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    store.getState().dispose(); next.getState().dispose();
  });

  it('debounces rapid edits into one request for the current draft', async () => {
    const { requests, resolve } = deferredAnalyzer();
    const { store } = await workspace();
    render(<MarkdownPreview store={store} />);
    for (let index = 0; index < 12; index++) act(() => store.getState().edit({ ...store.getState().draft!, content: markdownContent(`# version ${index}`) }));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.request).toMatchObject({ source: '# version 11', localVersion: 12 });
    await act(async () => resolve(0));
    expect(screen.getByRole('heading', { name: 'version 11' })).toBeInTheDocument(); store.getState().dispose();
  });

  it('allows complete source autosave after preview failure and supports preview retry', async () => {
    const { requests, resolve } = deferredAnalyzer();
    const { store, save } = await workspace();
    render(<MarkdownPreview store={store} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    await act(async () => requests[0]!.reject(new Error('parser diagnostic')));
    expect(screen.getByRole('alert')).toHaveTextContent('parser diagnostic');
    const content = { ...markdownContent(markdownSources[5]), textFormat: { encoding: 'utf-8' as const, bom: true, eol: 'crlf' as const } };
    act(() => store.getState().edit({ ...store.getState().draft!, content }));
    await waitFor(() => expect(store.getState().saveStatus).toBe('saved'));
    expect(store.getState().editorInvalid).toBe(false);
    expect(save.mock.calls[0]?.[1].content).toEqual(content);
    fireEvent.click(screen.getByRole('button', { name: '重试预览' }));
    await waitFor(() => expect(requests).toHaveLength(2));
    await act(async () => resolve(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); store.getState().dispose();
  });
});
