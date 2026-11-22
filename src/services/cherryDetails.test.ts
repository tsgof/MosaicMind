// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { convertMarkdownExport, markdownPrintHtml, renderMarkdownHtml } from './markdownFormatExport';
import { analyzeMarkdown } from './markdownPipeline';

const parseHtml = (value: string) => new DOMParser().parseFromString(value, 'text/html');
const source = [
  '+++ **Example**', 'Body [reference][link].', '', '- First item', '+++', '',
  '+++- Open example', '```js', '+++ Looks like a title', '+++', '```', '++ Next entry', 'Next body.', '', '| Key | Value |', '| --- | --- |', '| Kept | In export |', '+++', '',
  'After the group.', '', '[link]: https://example.com', '',
].join('\r\n');

it('preserves detail body Markdown, source offsets, code literals and cross-document references', () => {
  const analysis = analyzeMarkdown('\ufeff' + source);
  const html = parseHtml(renderMarkdownHtml(analysis.tree));
  const entries = [...html.querySelectorAll('details')];
  expect(entries.map(entry => [entry.querySelector('summary')?.textContent, entry.open])).toEqual([
    ['Example', false], ['Open example', true], ['Next entry', false],
  ]);
  expect(entries[0]?.querySelector('summary strong')?.textContent).toBe('Example');
  expect(entries[0]?.querySelector('ul li')?.textContent).toBe('First item');
  expect(entries[0]?.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  expect(entries[1]?.querySelector('pre')?.textContent).toContain('+++ Looks like a title\n+++');
  expect(html.body.lastElementChild?.textContent).toBe('After the group.');
  expect(analysis.derived?.outline).toEqual([]);
  const first = analysis.ast.children[0]?.position;
  expect(('\ufeff' + source).slice(first?.start.offset, first?.end.offset)).toBe(source.slice(0, source.indexOf('+++\r\n\r\n') + 3));
});

it('keeps raw HTML inert, ignores code and does not consume an unterminated group', () => {
  const input = '```md\n+++ In a fence\nNot a disclosure\n+++\n```\n\n' +
    '<details open onclick="bad()"><summary>Raw</summary>Body</details>\n\n+++ Unclosed\nPlain body';
  const html = parseHtml(renderMarkdownHtml(analyzeMarkdown(input).tree));
  expect(html.querySelector('details, summary, [onclick]')).toBeNull();
  expect(html.body.textContent).toContain('Not a disclosure');
  expect(html.body.textContent).toContain('<details open onclick="bad()">');
  expect(html.body.textContent).toContain('+++ Unclosed');
});

it('keeps HTML interactive and emits all bodies as visible content in print and Word', async () => {
  const html = await convertMarkdownExport(source, 'Detail', 'html');
  expect(parseHtml(new TextDecoder().decode(html.data)).querySelector('details:not([open]) summary')?.textContent).toBe('Example');
  const print = parseHtml(await markdownPrintHtml(analyzeMarkdown(source).tree, 'Detail', false, new Map()));
  expect(print.querySelector('details')).toBeNull();
  expect(print.body.textContent).toContain('Body reference.');
  expect(print.body.textContent).toContain('Next body.');
  const doc = await convertMarkdownExport(source, 'Detail', 'docx');
  const xml = strFromU8(unzipSync(doc.data)['word/document.xml']!);
  expect(xml).toMatch(/Example.*Body .*First item.*Open example.*Next entry.*Next body\./su);
  const rst = await convertMarkdownExport(source, 'Detail', 'rst');
  const text = new TextDecoder().decode(rst.data);
  expect(text).toMatch(/Example\nBody[^\n]+\n- First item/u);
  expect(text).toContain('Kept | In export');
});
