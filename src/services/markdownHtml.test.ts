// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { analyzeMarkdown } from './markdownPipeline';
import { renderMarkdownClipboardHtml } from './markdownHtml';

it('produces one portable fragment with semantic formatting and no active or private preview payload', () => {
  const asset = 'mosaicmind-asset://123e4567-e89b-42d3-a456-426614174000';
  const source = [
    '# 标题', '**粗体** [有效](https://example.test/a) [无效](file:///C:/PRIVATE.txt) [附件](' + asset + ')',
    '| 列 | 数 |\n| -- | --: |\n| 内容 | 42 |',
    '```js\nfirst();\n  second();\n```',
    '- [x] 任务', `![受管图](${asset}) ![外图](https://example.test/never.png)`,
    '<img src="https://example.test/raw.png" onerror="unsafe()">', '公式 $x^2$。',
  ].join('\n\n');
  const markup = renderMarkdownClipboardHtml(analyzeMarkdown(source).tree);
  const body = new DOMParser().parseFromString(markup, 'text/html').body;
  expect(body.querySelector('h1')?.textContent).toBe('标题');
  expect(body.querySelector('strong')?.textContent).toBe('粗体');
  expect(body.querySelector('td[align="right"]')?.textContent).toBe('42');
  expect(body.querySelector('pre')?.textContent).toBe('first();\n  second();');
  expect([...body.querySelectorAll('a')].map(a => a.href)).toEqual(['https://example.test/a']);
  expect(body.querySelector('img, input, script, iframe, style, link, [data-source-start], [onerror]')).toBeNull();
  expect(body.textContent).toMatch(/\[x\]\s+\u4efb\u52a1/u);
  expect(body.textContent).toContain('[图片：受管图]');
  expect(body.textContent).toContain('[图片：外图]');
  expect(body.textContent).toContain('公式 x^2');
  expect(markup).not.toContain(asset);
  expect(markup).not.toContain('never.png');
});
