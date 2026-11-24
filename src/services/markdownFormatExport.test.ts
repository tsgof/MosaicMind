// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { convertMarkdownExport, markdownExportFormats, markdownPrintHtml } from './markdownFormatExport';
import { analyzeMarkdown } from './markdownPipeline';
import fixture from '../../docs/verification/fixtures/markdown-format-test.md?raw';
import fullSuite from '../../markdown-test-suite.md?raw';

describe('permissive-license Markdown export formats', () => {
  it('exports image presentation as safe placeholders without reading resource bytes', async () => {
    const source = ':image[![说明](mosaicmind-resource:12345678-1234-1234-1234-123456789abc)]{width="320px" align="center"}';
    for (const format of ['html', 'html-plain'] as const) {
      const html = new TextDecoder().decode((await convertMarkdownExport(source, '图片尺寸', format)).data);
      const document = new DOMParser().parseFromString(html, 'text/html');
      const placeholder = [...document.querySelectorAll('span')].find(node => node.textContent?.includes('图片未加载'));
      expect(placeholder?.style.width).toBe('320px'); expect(placeholder?.style.marginLeft).toBe('auto'); expect(placeholder?.style.marginRight).toBe('auto');
      expect(document.querySelector('img')).toBeNull(); expect(placeholder?.textContent).toContain('mosaicmind-resource:');
    }
  });
  const source = fixture;
  it('exports both hard breaks from the full Markdown test suite', async () => {
    for (const format of ['html', 'html-plain'] as const) {
      const html = new TextDecoder().decode((await convertMarkdownExport(fullSuite, '换行验收', format)).data);
      const document = new DOMParser().parseFromString(html, 'text/html');
      for (const label of ['硬换行测试（行尾两个空格）：', '反斜杠硬换行：']) {
        const paragraph = [...document.querySelectorAll('p')].find(node => node.textContent?.startsWith(label));
        expect(paragraph?.querySelectorAll('br'), format + ': ' + label).toHaveLength(1);
      }
    }
  });
  it('exports exact table breaks to HTML, Word XML and print markup without enabling raw HTML', async () => {
    const grid = '| 标题 | 值 |\n| --- | --- |\n| 真换行 | **上<br>下** |\n' +
      '| 字面 | `<br>` \\<br> &lt;br&gt; <br onclick="x()"> <br/> |\n\n正文<br>字面';
    for (const format of ['html', 'html-plain'] as const) {
      const html = new TextDecoder().decode((await convertMarkdownExport(grid, '表格换行', format)).data);
      const document = new DOMParser().parseFromString(html, 'text/html');
      expect(document.querySelector('td strong br')).not.toBeNull();
      expect(document.querySelectorAll('br')).toHaveLength(1);
      expect(document.querySelector('[onclick]')).toBeNull();
      expect(document.querySelector('p')?.textContent).toBe('正文<br>字面');
    }
    const print = await markdownPrintHtml(analyzeMarkdown(grid).tree, '表格换行', false, new Map());
    expect(new DOMParser().parseFromString(print, 'text/html').querySelectorAll('td strong br')).toHaveLength(1);
    const word = await convertMarkdownExport(grid, '表格换行', 'docx');
    const xml = strFromU8(unzipSync(word.data)['word/document.xml']!);
    expect(xml).toMatch(/<w:t[^>]*>上<\/w:t>.*?<w:br\/>.*?<w:t[^>]*>下<\/w:t>/u);
    expect(xml.match(/<w:br\/>/gu)).toHaveLength(1);
  });

  it('exports sanitized styled and unstyled HTML with GFM tables', async () => {
    const styled = new TextDecoder().decode((await convertMarkdownExport(source, 'A & B', 'html')).data);
    const plain = new TextDecoder().decode((await convertMarkdownExport(source, 'A & B', 'html-plain')).data);
    expect(styled).toContain('<style>');
    expect(plain).not.toContain('<style>');
    for (const html of [styled, plain]) {
      expect(html).toContain('<table>');
      expect(html).toContain('<strong>粗体</strong>');
      expect(html).toContain('A &amp; B');
      expect(html).not.toContain('<script>');
      expect(html).toContain('图片未加载');
      expect(html).toContain('待检查项目');
    }
    expect(styled).toContain('table-layout:auto');
    expect(styled).toMatch(/<input type="checkbox" disabled(?:=""|) checked(?:=""|)>/);
  });
  it('preserves checked task state and constrains wide tables in rendered document markup', async () => {
    const markdown = '| 表头 | 很长的列标题 |\n| --- | --- |\n| 内容 | Pneumonoultramicroscopicsilicovolcanoconiosis-supercalifragilisticexpialidocious |\n\n- [x] 已完成\n- [ ] 待办';
    const html = new TextDecoder().decode((await convertMarkdownExport(markdown, '任务与表格', 'html')).data);
    expect(html).toContain('<input type="checkbox" disabled checked>');
    expect(html).toContain('<input type="checkbox" disabled>');
    const { analyzeMarkdown } = await import('./markdownPipeline');
    const tree = analyzeMarkdown(markdown).tree;
    expect(tree.children.some(node => node.type === 'element' && node.tagName === 'table')).toBe(true);
  });
  it('renders formulas, GFM alerts, footnotes and Mermaid as stable export markup', async () => {
    const markdown = '$E=mc^2$\n\n$$\na+b\n$$\n\n> [!NOTE]\n> 内容\n\n正文[^n]\n\n[^n]: 脚注\n\n```mermaid\ngraph LR; A-->B\n```';
    const html = new TextDecoder().decode((await convertMarkdownExport(markdown, '扩展', 'html')).data);
    expect(html).toContain('class="katex"');
    expect(html).toContain('markdown-alert-note');
    expect(html).toContain('href="#markdown-preview-fn-n"');
    expect(html).toContain('id="markdown-preview-fnref-n"');
    expect(html).toContain('图表渲染失败，源码已保留');
    expect(html).toContain('graph LR; A--&gt;B');
    expect(html).toContain('table-layout:auto');
  });
  it('converts the fixture through every text-based format and preserves key content', async () => {
    const textFormats = ['rtf', 'latex', 'mediawiki', 'rst', 'textile', 'opml'] as const;
    for (const format of textFormats) {
      const result = await convertMarkdownExport(source, 'MosaicMind 验收', format);
      const text = new TextDecoder().decode(result.data);
      expect(result.data.length, format).toBeGreaterThan(0);
      expect(text, format).toContain('MosaicMind');
      if (format === 'rtf') {
        expect(text).toMatch(/^\{\\rtf1/);
        expect(text).toContain('\\u');
      } else {
        expect(text, format).toContain('中文');
      }
    }
  });
  it('produces declared text formats and an XML-safe OPML outline', async () => {
    const output = async (format: Parameters<typeof convertMarkdownExport>[2]) => new TextDecoder().decode((await convertMarkdownExport('# 标题 &\n\n正文', '', format)).data);
    expect(await output('opml')).toContain('text="标题 &amp;"');
    expect(await output('rtf')).toContain('\\u');
    expect(new TextDecoder().decode((await convertMarkdownExport('# A_B', '', 'latex')).data)).toContain('A\\_B');
    expect(await output('mediawiki')).toContain('=标题 &=');
    expect(await output('textile')).toContain('h1. 标题 &');
    expect(await output('rst')).toContain('标题 &\n====');
  });
  it('keeps the user-facing set explicit and distinct', () => {
    expect(markdownExportFormats.map((format) => format.id)).toEqual([
      'md',
      'html',
      'html-plain',
      'rtf',
      'latex',
      'mediawiki',
      'rst',
      'textile',
      'opml',
      'docx',
      'pdf',
      'png',
      'epub',
    ]);
  });
  it('writes a real DOCX package containing Chinese headings, paragraphs, and tables', async () => {
    const artifact = await convertMarkdownExport(source, '测试文档', 'docx');
    expect(artifact.format).toBe('docx');
    expect([...artifact.data.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const documentXml = strFromU8(unzipSync(artifact.data)['word/document.xml']!);
    expect(documentXml).toContain('中文与文本');
    expect(documentXml).toContain('<w:tbl>');
    expect(documentXml).toContain('粗体');
    expect(documentXml).toContain('console.log');
  });
  it('generates an EPUB package from the sanitized HTML tree', async () => {
    const artifact = await convertMarkdownExport(source, '测试书籍', 'epub');
    expect(artifact.format).toBe('epub');
    expect([...artifact.data.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const files = unzipSync(artifact.data);
    expect(strFromU8(files.mimetype!)).toBe('application/epub+zip');
    expect(Object.entries(files).some(([name, file]) => /xhtml$/.test(name) && strFromU8(file).includes('中文与文本'))).toBe(true);
    expect(Object.entries(files).some(([name, file]) => /xhtml$/.test(name) && strFromU8(file).includes('<table>'))).toBe(true);
  });
});
