// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { analyzeMarkdown } from './markdownPipeline';
import { convertMarkdownExport, markdownPrintHtml } from './markdownFormatExport';

it('uses a block image in print and preserves a labeled placeholder in Word', async () => {
  const id = '12345678-1234-1234-1234-123456789abc';
  const source = `:image[![Diagram](mosaicmind-resource:${id})]{width="240px" align="float-right"}\n\nFollowing paragraph.`;
  const html = await markdownPrintHtml(analyzeMarkdown(source).tree, 'Layout', false, new Map([[id, 'data:image/png;base64,AA==']]));
  const page = new DOMParser().parseFromString(html, 'text/html');
  const image = page.querySelector('img');
  expect(image?.alt).toBe('Diagram');
  expect(image?.style.width).toBe('240px');
  expect(image?.style.display).toBe('block');
  expect(image?.style.marginLeft).toBe('auto');
  expect(image?.style.cssFloat).toBe('');
  expect(page.body.textContent).toContain('Following paragraph.');
  const doc = await convertMarkdownExport(source, 'Layout', 'docx');
  const xml = strFromU8(unzipSync(doc.data)['word/document.xml']!);
  expect(xml).toMatch(/\[图片：Diagram\].*Following paragraph\./su);
});
