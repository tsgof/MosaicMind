// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { convertRichPaste } from './richPasteConversion';
import { planRichPaste } from './richPaste';
import { analyzeMarkdown } from '../services/markdownPipeline';

it('converts website semantics, safe links, tasks, code and literal table pipes', () => {
  const converted = convertRichPaste('<h2>网页标题</h2><p><b>重点</b>与<span style="font-style:italic">斜体</span><del>删除</del><a href="https://example.com/a(b)">来源</a></p><ul><li><input type="checkbox" checked>完成</li></ul><pre><code>a &lt; b\n  c</code></pre><table>\n<tbody>\n<tr><th>名字</th><th align="right">值</th></tr><tr><td>a | b</td><td>42<br>行</td></tr></tbody></table>');
  expect(converted.markdown).toContain('## 网页标题');
  expect(converted.markdown).toContain('**重点**'); expect(converted.markdown).toContain('*斜体*');
  expect(converted.markdown).toContain('~~删除~~'); expect(converted.markdown).toContain('[来源](<https://example.com/a(b)>)');
  expect(converted.markdown).toMatch(/- +\[x\] 完成/);
  expect(converted.markdown).toContain('a < b\n  c');
  expect(converted.markdown).toContain('a \\| b');
  const analysis = analyzeMarkdown(converted.markdown);
  expect(analysis.ast.children.some(node => node.type === 'table')).toBe(true);
  expect(converted.warnings).toEqual([]);
});

it('handles Word fragment wrappers, styled emphasis, headings and nested numbered lists', () => {
  const html = '<html><style>evil</style><body>outside<!--StartFragment--><p class="MsoHeading1">Word 标题</p>' +
    '<p style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">3.<span>&nbsp;</span></span><span style="font-weight:700">第一项</span></p>' +
    '<p style="mso-list:l0 level2 lfo1"><span style="mso-list:Ignore">a.&nbsp;</span>子项</p>' +
    '<p style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">4.&nbsp;</span>第二项</p><!--EndFragment-->outside</body></html>';
  const { markdown } = convertRichPaste(html);
  expect(markdown).toContain('# Word 标题'); expect(markdown).toMatch(/3\. +\*\*第一项\*\*/);
  expect(markdown).toMatch(/\n +1\. +子项/); expect(markdown).toMatch(/4\. +第二项/);
  expect(markdown).not.toMatch(/outside|mso|evil|&nbsp;/);
});

it('drops executable markup and hidden content, never grants clipboard image or local link authority', () => {
  const { markdown, warnings } = convertRichPaste('<script>evil()</script><iframe src="https://bad.test"></iframe><p onclick="evil()">可见<span hidden>隐藏</span><a href="javascript:alert(1)">危险</a><a href="file:///secret">本地</a><a href="/relative">相对</a><img src="https://bad.test/track" onerror="evil()" alt="图示"></p>');
  expect(markdown).toContain('可见危险本地相对'); expect(markdown).toContain('图示');
  expect(markdown).not.toMatch(/evil|bad\.test|secret|javascript|隐藏|<img|!\[/);
  expect(warnings).toHaveLength(2);
});

it('promotes table header, pads short rows and visibly degrades merged tables', () => {
  const simple = convertRichPaste('<table><tr><td>名字</td><td>值</td></tr><tr><td>甲</td></tr></table>');
  expect(simple.markdown).toContain('| 名字 | 值 |'); expect(simple.markdown).toContain('| 甲 |  |');
  expect(simple.warnings.join()).toContain('首行');
  const complex = convertRichPaste('<table><tr><td colspan="2">合并</td></tr><tr><td>一</td><td>二</td></tr></table>');
  expect(complex.markdown).toContain('合并'); expect(complex.markdown).toContain('一'); expect(complex.markdown).toContain('二');
  expect(complex.warnings.join()).toContain('分段文字');
});

it('patches only a fixed selection, respects CRLF/surrogate boundaries and separates pasted blocks', () => {
  const source = '\ufeff前言🧩  \r\n\r\n目标\r\n\r\n:unknown[后文]  \r\n';
  const from = source.indexOf('目标'), plan = { source, from, to: from + 2, html: '<p><b>替换</b></p>', eol: 'crlf' as const };
  const patch = planRichPaste(plan).patches[0]!;
  expect(patch).toEqual({ from, to: from + 2, expected: '目标', insert: '**替换**' });
  expect(source.slice(0, patch.from) + patch.insert + source.slice(patch.to)).toBe(source.replace('目标', '**替换**'));
  expect(() => planRichPaste({ ...plan, from: source.indexOf('🧩') + 1 })).toThrow();
  expect(() => planRichPaste({ ...plan, from: source.indexOf('\n') })).toThrow();
  expect(planRichPaste({ source: '左右', from: 1, to: 1, html: '<h1>标题</h1>', eol: 'lf' }).patches[0]!.insert).toBe('\n\n# 标题\n\n');
});

it('rejects empty/oversized/deep clipboard payloads without truncation', () => {
  for (const html of ['<script>only()</script>', 'a'.repeat(1048577), '<div>'.repeat(66) + '深' + '</div>'.repeat(66), '<b>x</b>'.repeat(10001)]) expect(() => convertRichPaste(html)).toThrow();
});
