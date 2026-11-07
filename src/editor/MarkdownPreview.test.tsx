// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Root } from 'hast';
import { analyzeMarkdown, sanitizePreviewTree, type MarkdownParseRequest, type MarkdownParseResult } from '../services/markdownPipeline';
import { createMarkdownAnalyzer } from '../services/markdownPreviewClient';
import { MarkdownPreview, MarkdownPreviewContent } from './MarkdownPreview';
import { createWorkspaceStore } from '../state/workspace';
import type { NoteRepository } from '../repositories/noteRepository';
import type { Note, NoteDraft } from '../domain/notes';
import { markdownContent } from '../domain/noteContent';
import { markdownSources } from '../test/fixtures/noteFidelity';
import { managedImageCache } from '../services/resourceResolver';
import fullSuite from '../../markdown-test-suite.md?raw';

vi.mock('../services/markdownPreviewClient', () => ({ createMarkdownAnalyzer: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function show(source: string, openLink = vi.fn().mockResolvedValue(undefined)) {
  const analysis = analyzeMarkdown(source);
  return { ...render(<MarkdownPreviewContent analysis={analysis} openLink={openLink} />), analysis, openLink };
}

describe('actual CommonMark and GFM preview rendering', () => {
  it('renders the complete Markdown test suite without losing core CommonMark/GFM semantics', () => {
    const { container } = show(fullSuite);
    expect(container.querySelectorAll('h1,h2,h3,h4,h5,h6').length).toBeGreaterThanOrEqual(21);
    expect(container.querySelectorAll('table').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll('button.preview-link').length).toBeGreaterThanOrEqual(8);
    expect(container.querySelectorAll('input[type="checkbox"]:checked').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('del')).toHaveTextContent('删除线');
    expect(container.querySelector('pre code')).toBeInTheDocument();
    expect(container.textContent).toContain('第一个脚注的内容');
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.markdown-mermaid')).toHaveTextContent('D[发布]');
    expect(container.querySelectorAll('.markdown-alert')).toHaveLength(5);
  });
  it('keeps cached links working across analyses and cleans images only at note change or unmount', async () => {
    const clear = vi.spyOn(managedImageCache, 'clear'), openLink = vi.fn().mockResolvedValue(undefined);
    const first = analyzeMarkdown('[链接](https://example.com)\n\nfirst'), next = analyzeMarkdown('[链接](https://example.com)\n\nnext');
    const view = render(<MarkdownPreviewContent analysis={first} noteId="first-note" openLink={openLink} />);
    const link = screen.getByRole('link', { name: '链接' });
    view.rerender(<MarkdownPreviewContent analysis={next} noteId="first-note" openLink={openLink} />);
    expect(screen.getByRole('link', { name: '链接' })).toBe(link);
    expect(clear).not.toHaveBeenCalled();
    openLink.mockImplementationOnce(() => { throw new Error('同步打开失败'); });
    fireEvent.click(link);
    expect(await screen.findByRole('alert')).toHaveTextContent('同步打开失败');
    view.rerender(<MarkdownPreviewContent analysis={next} noteId="second-note" openLink={openLink} />);
    expect(clear.mock.calls).toEqual([['first-note']]);
    view.unmount();
    expect(clear.mock.calls).toEqual([['first-note'], ['second-note']]);
    clear.mockRestore();
  });
  it('keeps CRLF Front Matter opaque and preserves following source positions, while unclosed blocks remain visible', () => {
    const source = '---\r\ntitle: 🧩\r\n...\r\n\r\n# after\r\n';
    const { container, analysis } = show(source);
    expect(container.querySelector('pre code')?.textContent).toBe('---\r\ntitle: 🧩\r\n...');
    const heading = analysis.ast.children.find(node => node.type === 'heading');
    expect(heading?.position?.start).toEqual({ line: 5, column: 1, offset: source.indexOf('# after') });
    cleanup();
    expect(show('---\ntitle: unfinished').container.textContent).toContain('title: unfinished');
  });
  it('renders structural and inline semantics with original AST and preview source offsets', () => {
    const source = '# 一级\n\n段落 **加粗** *强调* ~~删除~~ `inline`\\\n硬换行\n\n> 引用\n\n---\n\n### 三级\n';
    const { container, analysis } = show(source);
    expect(screen.getByRole('heading', { name: '一级', level: 1 })).toHaveAttribute('data-source-start', '0');
    expect(screen.getByRole('heading', { name: '三级', level: 3 })).toBeInTheDocument();
    expect(container.querySelector('strong')).toHaveTextContent('加粗');
    expect(container.querySelector('em')).toHaveTextContent('强调');
    expect(container.querySelector('del')).toHaveTextContent('删除');
    expect(container.querySelector('code')).toHaveTextContent('inline');
    expect(container.querySelectorAll('br')).toHaveLength(1);
    expect(container.querySelector('blockquote p')).toHaveTextContent('引用');
    expect(container.querySelectorAll('hr')).toHaveLength(1);
    expect(analysis.ast.children[0]?.position).toEqual({ start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 5, offset: 4 } });
  });
  it('renders ordered/nested lists and read-only GFM tasks', () => {
    const { container } = show('3. 第一项\n   - 嵌套\n     - 深层\n4. 第二项\n\n- [x] 完成\n- [ ] 待办\n');
    expect(container.querySelector('ol')).toHaveAttribute('start', '3');
    expect(container.querySelector('ol > li > ul > li > ul > li')).toHaveTextContent('深层');
    const tasks = screen.getAllByRole('checkbox');
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toBeChecked(); expect(tasks[1]).not.toBeChecked();
    tasks.forEach(task => expect(task).toBeDisabled());
  });
  it('handles escaped table pipes, alignments, missing/excess cells and surrounding paragraphs', () => {
    const { container } = show('before\n\n| 左 | 中 | 右 |\n| :--- | :---: | ---: |\n| a \\| b | `x` | ~~值~~ |\n| short |\n| 1 | 2 | 3 | ignored |\n\nafter\n');
    expect(container.querySelectorAll('thead th')).toHaveLength(3);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(container.querySelectorAll('tbody td')).toHaveLength(9);
    expect(container.querySelector('tbody td')).toHaveTextContent('a | b');
    expect(container.querySelector('th[align="center"]')).toHaveTextContent('中');
    expect(container.textContent).toContain('after'); expect(container.textContent).not.toContain('ignored');
  });
  it('keeps backtick/tilde fences literal and renders Mermaid with a readable loading fallback', () => {
    const { container } = show('```unknown-lang\n# literal\n- [x] not task\n<table>\n```\n\n~~~js\nconst value = "<img onerror=evil()>";\n~~~\n\n```mermaid\ngraph TD; A-->B\n```\n');
    expect(container.querySelectorAll('pre')).toHaveLength(3);
    expect(container.querySelectorAll('h1, table, img, input, svg')).toHaveLength(0);
    expect(container.querySelector('pre code')?.textContent).toBe('# literal\n- [x] not task\n<table>');
    expect(screen.getByText('unknown-lang')).toBeInTheDocument();
    expect(container.querySelector('pre code span.hljs-keyword')).toHaveTextContent('const');
    expect(container.querySelector('.markdown-mermaid')).toHaveTextContent('graph TD; A-->B');
    expect(container.querySelectorAll('.markdown-mermaid svg')).toHaveLength(0);
  });
  it('renders formulas and bidirectional footnotes while preserving unsafe HTML and unknown extensions inertly', () => {
    const source = '---\ntitle: 原样\nextra: "<script>"\n---\n\n$x^2$\n\n$$\na+b\n$$\n\n正文[^n]\n\n[^n]: 脚注原文\n\n:::custom\n[[未知|别名]]\n:::\n\n<div onclick="evil()">HTML</div>\n';
    const { container, analysis } = show(source);
    expect(container.querySelector('pre code')?.textContent).toBe(source.slice(0, source.indexOf('\n\n')));
    for (const text of [':::custom', '[[未知|别名]]', '<div onclick="evil()">HTML</div>']) expect(container.textContent).toContain(text);
    expect(container.querySelector('.katex')).toBeInTheDocument();
    expect(container.querySelectorAll('.footnotes li')).toHaveLength(1);
    expect(container.querySelector('.footnotes a[href^="#markdown-preview-fnref-"]')).toBeInTheDocument();
    expect(container.querySelector('a[href^="#markdown-preview-fn-"]')).toBeInTheDocument();
    expect(container.querySelectorAll('div[onclick], script, [onclick]')).toHaveLength(0);
    expect(analysis.ast.children[0]?.type).toBe('frontMatter');
  });
  it('renders every GFM alert as a labeled accessible aside', () => {
    const source = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'].map(kind => '> [!' + kind + ']\n> 正文').join('\n\n');
    const { container } = show(source);
    expect([...container.querySelectorAll('.markdown-alert')].map(node => node.textContent?.replace(/\s/g, ''))).toEqual(['说明正文', '提示正文', '重要正文', '警告正文', '注意正文']);
    expect(container.querySelectorAll('aside')).toHaveLength(5);
  });
  it('opens inline/reference/autolinks only on deliberate activation and reports native failures', async () => {
    const { container, openLink } = show('[内联](https://example.com/a) [引用][r]\n\nhttps://example.org/a_(b).\n\n[r]: https://example.net\n');
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(openLink).not.toHaveBeenCalled();
    expect(container.querySelectorAll('a[href]')).toHaveLength(0);
    fireEvent.click(screen.getByRole('link', { name: '内联' }));
    expect(openLink).toHaveBeenCalledWith('https://example.com/a');
    openLink.mockRejectedValueOnce(new Error('系统拒绝打开'));
    fireEvent.click(screen.getByRole('link', { name: '引用' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('系统拒绝打开');
  });
});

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

async function workspace(source = '# initial', id = 'note-one') {
  const content = markdownContent(source);
  const note: Note = { id, title: 'test', content, plainText: source, excerpt: source, revision: 1, createdAt: '', updatedAt: '', deletedAt: null };
  const save = vi.fn(async (_id: string, draft: NoteDraft, revision: number) => ({ ...note, ...draft, revision: revision + 1 }));
  const repository = { get: async () => note, listPage: async () => ({ items: [], nextCursor: null }), getOrganization: async () => ({ folderId: null, favorite: false }), save } as unknown as NoteRepository;
  const store = createWorkspaceStore(repository, 20);
  await store.getState().openNote(note.id);
  return { store, save };
}
function deferredAnalyzer() {
  const requests: { request: MarkdownParseRequest; resolve: (result: MarkdownParseResult) => void; reject: (error: Error) => void; isCurrent?: (() => boolean) | undefined }[] = [];
  vi.mocked(createMarkdownAnalyzer).mockReturnValue({
    analyze: (request, isCurrent) => new Promise((resolve, reject) => { requests.push({ request, resolve, reject, isCurrent }); }), dispose: vi.fn(),
  });
  const resolve = (index: number) => { const entry = requests[index]!; entry.resolve({ ...entry.request, analysis: analyzeMarkdown(entry.request.source) }); };
  return { requests, resolve };
}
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
