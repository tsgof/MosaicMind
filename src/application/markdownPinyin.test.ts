// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { convertMarkdownExport, markdownPrintHtml } from '../services/markdownFormatExport';
import { htmlNode } from '../services/markdownHtml';
import { planMarkdownPinyin } from './markdownPinyin';

const marker = ':pinyin[重阳]{reading="chóng yáng"}';

it('wraps only the fixed text while preserving adjacent Chinese and CRLF', () => {
  const source = '# 日历\r\n\r\n今天是重阳节。\r\n', from = source.indexOf('重阳');
  expect(planMarkdownPinyin({ source, from, to: from + 2, base: '重阳', reading: ' chóng yáng ' }))
    .toEqual({ from, to: from + 2, expected: '重阳', insert: marker });
  expect(planMarkdownPinyin({ source: '', from: 0, to: 0, base: '重阳', reading: 'chóng yáng' }).insert).toBe(marker);
});

it.each(['`重阳`', '```md\n重阳\n```', '$重阳$', '[重阳](https://example.org)', '<div>\n重阳\n</div>', marker])('rejects writes inside %s', source => {
  const from = source.indexOf('重阳');
  expect(() => planMarkdownPinyin({ source, from, to: from + 2, base: '重阳', reading: 'chóng yáng' })).toThrow();
});

it('rejects replacing unrelated text and injection instead of treating a reading as markup', () => {
  expect(() => planMarkdownPinyin({ source: '重量', from: 0, to: 2, base: '重阳', reading: 'chóng yáng' })).toThrow();
  expect(() => planMarkdownPinyin({ source: '重阳', from: 0, to: 2, base: '重阳', reading: 'abc" onclick="x' })).toThrow();
});

it('renders only explicit valid directives through safe preview, clipboard, and export', async () => {
  const source = [marker, '{name|fallback}', '`' + marker + '`', '\\' + marker,
    ':pinyin[重阳]{reading="x" onclick="x"}', '<ruby onclick="x">字<rt>zì</rt></ruby>'].join('\n\n');
  const analysis = analyzeMarkdown(source);
  const fragment = analysis.tree.children.map(node => htmlNode(node, false, undefined, true)).join('');
  const doc = new DOMParser().parseFromString(fragment, 'text/html');
  expect(doc.querySelectorAll('ruby')).toHaveLength(1);
  expect(doc.querySelector('ruby rt')?.textContent).toBe('chóng yáng');
  expect(doc.querySelector('[onclick]')).toBeNull();
  expect(doc.body.textContent).toContain('{name|fallback}');
  expect(doc.body.textContent).toContain(':pinyin[重阳]{reading="x" onclick="x"}');
  for (const format of ['html', 'html-plain'] as const) {
    expect(strFromU8((await convertMarkdownExport(source, '注音', format)).data)).toContain('<ruby>重阳<rt>chóng yáng</rt></ruby>');
  }
  expect(await markdownPrintHtml(analysis.tree, '注音', false, new Map())).toContain('<ruby>重阳<rt>chóng yáng</rt></ruby>');
  expect(strFromU8((await convertMarkdownExport(source, '注音', 'md')).data)).toBe(source);
  const docx = unzipSync((await convertMarkdownExport(marker, '注音', 'docx')).data);
  expect(strFromU8(docx['word/document.xml']!)).toContain('重阳（chóng yáng）');
});
