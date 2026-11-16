// @vitest-environment jsdom
import { show } from './MarkdownPreview.fixtures';
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { cleanup,fireEvent,render,screen } from '@testing-library/react';

import { describe,expect,it,vi } from 'vitest';

import { analyzeMarkdown } from '../services/markdownPipeline';

import { MarkdownPreviewContent } from './MarkdownPreview';

import { managedImageCache } from '../services/resourceResolver';

import fullSuite from '../../markdown-test-suite.md?raw';
describe('actual CommonMark and GFM preview rendering', () => {

  it.each(['\n', '\r\n'])('toggles code line numbers without changing highlighted code for %j', eol => {
    const analysis = analyzeMarkdown(['- 列表', '', '  ```js', '  const a = 1;', '', '  const b = 2;', '  ```', '', '```', '```'].join(eol));
    const view = render(<MarkdownPreviewContent analysis={analysis} />);
    const original = [...view.container.querySelectorAll('pre code')].map(node => node.textContent);
    expect(view.container.querySelector('.preview-line-numbers')).toBeNull();
    view.rerender(<MarkdownPreviewContent analysis={analysis} codeLineNumbers />);
    const gutters = view.container.querySelectorAll('.preview-line-numbers');
    expect([...gutters].map(node => node.textContent)).toEqual(['1\n2\n3', '1']);
    gutters.forEach(node => expect(node).toHaveAttribute('aria-hidden', 'true'));
    expect([...view.container.querySelectorAll('pre code')].map(node => node.textContent)).toEqual(original);
    expect(view.container.querySelector('.hljs-keyword')).toBeInTheDocument();
    view.rerender(<MarkdownPreviewContent analysis={analysis} codeLineNumbers={false} />);
    expect(view.container.querySelector('.preview-line-numbers')).toBeNull();
    expect([...view.container.querySelectorAll('pre code')].map(node => node.textContent)).toEqual(original);
  });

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
    const spaceBreak = [...container.querySelectorAll('p')].find(node => node.textContent?.startsWith('硬换行测试（行尾两个空格）：'));
    const slashBreak = [...container.querySelectorAll('p')].find(node => node.textContent?.startsWith('反斜杠硬换行：'));
    expect(spaceBreak?.querySelectorAll('br')).toHaveLength(1);
    expect(slashBreak?.querySelectorAll('br')).toHaveLength(1);
  });

  it.each(['\n', '\r\n'])('distinguishes soft and hard breaks with %j line endings', eol => {
    const source = ['普通段落', '仍在同段', '', '两个空格  ', '下一行', '', '反斜杠\\', '下一行', '', '`代码  `', '', '```text', '原样  ', '下一行\\', '```'].join(eol);
    const { container, analysis } = show(source);
    const paragraphs = container.querySelectorAll('p');
    expect(paragraphs).toHaveLength(4);
    expect(paragraphs[0]?.querySelector('br')).toBeNull();
    for (const [index, label] of [[1, '两个空格'], [2, '反斜杠']] as const) {
      const paragraph = paragraphs[index]!;
      expect(paragraph.querySelectorAll('br')).toHaveLength(1);
      expect(paragraph.firstChild?.textContent).toBe(label);
      expect(paragraph.lastChild?.textContent).toBe('下一行');
    }
    expect(container.querySelector('pre code')?.textContent).toBe('原样  ' + eol + '下一行\\');
    const breaks = analysis.ast.children.flatMap(node => node.type === 'paragraph' ? node.children.filter(child => child.type === 'break') : []);
    expect(breaks.map(node => source.slice(node.position!.start.offset, node.position!.end.offset))).toEqual(['  ' + eol, '\\' + eol]);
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
    expect(container.querySelector('.markdown-metadata-body')?.textContent).toBe('title: 🧩');
    expect(container.querySelector('.preview-code')).toBeNull();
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
    expect(container.querySelectorAll('h1, table, img, input, svg:not(.vector-button-paint):not(.vector-text-paint)')).toHaveLength(0);
    expect(container.querySelectorAll('pre svg')).toHaveLength(0);
    expect(container.querySelector('pre code')?.textContent).toBe('# literal\n- [x] not task\n<table>');
    expect(screen.getByText('unknown-lang')).toBeInTheDocument();
    expect(container.querySelector('pre code span.hljs-keyword')).toHaveTextContent('const');
    expect(container.querySelector('.markdown-mermaid')).toHaveTextContent('graph TD; A-->B');
    expect(container.querySelectorAll('.markdown-mermaid svg:not(.vector-button-paint):not(.vector-text-paint)')).toHaveLength(0);
  });

  it('renders formulas and bidirectional footnotes while preserving unsafe HTML and unknown extensions inertly', () => {
    const source = '---\ntitle: 原样\nextra: "<script>"\n---\n\n$x^2$\n\n$$\na+b\n$$\n\n正文[^n]\n\n[^n]: 脚注原文\n\n:::custom\n[[未知|别名]]\n:::\n\n<div onclick="evil()">HTML</div>\n';
    const { container, analysis } = show(source);
    expect(container.querySelector('.markdown-metadata-body')?.textContent).toBe('title: 原样\nextra: "<script>"');
    expect(container.querySelector('.markdown-metadata pre, .markdown-metadata code, .markdown-metadata .preview-line-numbers')).toBeNull();
    for (const text of [':::custom', '[[未知|别名]]', '<div onclick="evil()">HTML</div>']) expect(container.textContent).toContain(text);
    expect(container.querySelector('.katex')).toBeInTheDocument();
    expect(container.querySelectorAll('.footnotes li')).toHaveLength(1);
    expect(container.querySelector('.footnotes a[href^="#markdown-preview-fnref-"]')).toBeInTheDocument();
    expect(container.querySelector('a[href^="#markdown-preview-fn-"]')).toBeInTheDocument();
    expect(container.querySelectorAll('div[onclick], script, [onclick]')).toHaveLength(0);
    expect(analysis.ast.children[0]?.type).toBe('frontMatter');
  });

  it('keeps every paragraph in a multi-paragraph footnote visible', () => {
    const { container } = show('正文[^long]\n\n[^long]: 第一段脚注内容。\n\n    第二段脚注内容。');
    const footnote = container.querySelector('.footnotes li');
    expect(footnote?.querySelectorAll('p')).toHaveLength(2);
    expect(footnote).toHaveTextContent('第一段脚注内容。');
    expect(footnote).toHaveTextContent('第二段脚注内容。');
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
