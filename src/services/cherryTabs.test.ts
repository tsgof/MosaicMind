// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { convertMarkdownExport, markdownPrintHtml, renderMarkdownHtml } from './markdownFormatExport';
import { renderMarkdownClipboardHtml } from './markdownHtml';
import { analyzeMarkdown } from './markdownPipeline';

const parseHtml = (value: string) => new DOMParser().parseFromString(value, 'text/html');
const source = [
  ':::tabs', ':: **Windows**', 'Windows body [reference][link].', '', '```md', ':: Literal fence marker', ':::', '```',
  ':: macOS', '## Mac setup', '', 'Mac body.', '', '| Key | Value |', '| --- | --- |', '| Option | Visible in export |',
  ':::', '', 'Outside both pages.', '', '[link]: https://example.com', '',
].join('\r\n');

it('parses titled Markdown panels without changing original offsets or document-scoped references', () => {
  const input = '\ufeff' + source;
  const analysis = analyzeMarkdown(input);
  const position = analysis.ast.children[0]?.position;
  expect(input.slice(position?.start.offset, position?.end.offset)).toBe(source.slice(0, source.indexOf('\r\n\r\nOutside')));
  expect(analysis.derived?.outline.map(entry => [entry.text, entry.start])).toEqual([['Mac setup', input.indexOf('## Mac setup')]]);
  const html = parseHtml(renderMarkdownHtml(analysis.tree));
  expect([...html.querySelectorAll('p > strong')].map(node => node.textContent)).toEqual(['Windows', 'macOS']);
  expect(html.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  expect(html.querySelector('pre')?.textContent).toContain(':: Literal fence marker\n:::');
  expect(html.querySelector('td')?.textContent).toBe('Option');
  expect(html.body.lastElementChild?.textContent).toBe('Outside both pages.');
});

it.each([
  '```md\n:::tabs\n:: One\nBody one\n:::\n```',
  ':::tabs\nPreamble\n:: One\nBody one\n:::',
  ':::tabs\n:: One\nBody one',
  ':::tabs\n:: One\n```\nBody one\n:::',
  ':::tabs{onclick="bad()"}\n:: One\nBody one\n:::',
  '<div class="cherry-tabs" onclick="bad()">\n:::tabs\n:: One\nBody one\n:::\n</div>',
  ':::tabs\n' + Array.from({ length: 11 }, (_, i) => `:: Page ${i}\nBody one\n`).join('') + ':::',
])('does not activate unsupported or literal tab syntax: %s', (input) => {
  const html = parseHtml(renderMarkdownHtml(analyzeMarkdown(input).tree));
  expect(html.querySelector('strong, [onclick], [class="cherry-tabs"]')).toBeNull();
  expect(html.body.textContent).toContain(input.includes(':: One') ? ':: One' : ':: Page 10');
  expect(html.body.textContent).toContain('Body one');
});

it('serializes all tab titles and bodies in order in Word, print, HTML, clipboard and text exports', async () => {
  const analysis = analyzeMarkdown(source);
  const sequence = /Windows.*Windows body.*macOS.*Mac setup.*Mac body.*Visible in export/su;
  const print = await markdownPrintHtml(analysis.tree, 'Tabs', false, new Map());
  const clipboard = renderMarkdownClipboardHtml(analysis.tree);
  const doc = await convertMarkdownExport(source, 'Tabs', 'docx');
  const xml = strFromU8(unzipSync(doc.data)['word/document.xml']!);
  const html = await convertMarkdownExport(source, 'Tabs', 'html');
  const epub = await convertMarkdownExport(source, 'Tabs', 'epub');
  const chapter = Object.entries(unzipSync(epub.data)).filter(([name]) => /\.xhtml$/.test(name)).map(([, bytes]) => strFromU8(bytes)).join('');
  const rst = await convertMarkdownExport(source, 'Tabs', 'rst');
  for (const output of [print, clipboard, new TextDecoder().decode(html.data)]) {
    const page = parseHtml(output);
    expect(page.querySelector('input[type="radio"], [hidden], script')).toBeNull();
    expect(page.body.textContent).toMatch(sequence);
  }
  expect(xml).toMatch(sequence);
  expect(chapter).toMatch(sequence);
  expect(new TextDecoder().decode(rst.data)).toMatch(sequence);
});
