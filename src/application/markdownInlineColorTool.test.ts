import { expect, it } from 'vitest';
import { markdownInlineColorTool } from './markdownInlineColorTool';
import { planInlineColor } from '../editor/markdownFormatting';
import { convertMarkdownExport } from '../services/markdownFormatExport';

const plan = (source: string, anchor: number, head: number) => ({ source, selections: [{ anchor, head }], eol: 'crlf' as const,
  action: { kind: 'inlineColor' as const, paint: { layer: 'background' as const, color: '#ffe6cc' } } });
it('plans a reversible local patch without touching CRLF, adjacent text or foreground', () => {
  const source = '前缀\r\n\r\n!!#004d99 目标!!\r\n末尾';
  const start = source.indexOf('目标');
  const parts = planInlineColor(plan(source, start, start + 2));
  expect(parts).toHaveLength(1);
  const [patch] = parts;
  expect(patch).toEqual({ from: source.indexOf('!!'), to: start + 4, expected: '!!#004d99 目标!!', insert: '!!#004d99 !!!#ffe6cc 目标!!!!!' });
  expect(() => planInlineColor(plan('`命令`', 1, 3))).toThrow('format_unavailable');
  expect(() => planInlineColor(plan(source, start, start + 1))).toThrow('format_unavailable');
  expect(markdownInlineColorTool.input.shape.plan.safeParse({ ...plan('字', 0, 1), action: { kind: 'inlineColor', paint: { layer: 'background', color: 'url(file:)' } } }).success).toBe(false);
});
it('exports both Cherry delimiter orders and escapes without accepting arbitrary CSS', async () => {
  const source = '!!!#ffe6cc !!#004d99 反序!!!!!、!!#004d99 !!!#ffe6cc 正序\\!字!!!!!、!!!#ffaa00 底色!!!、!!!url 不解析!!!';
  const result = await convertMarkdownExport(source, '颜色', 'html-plain');
  const html = new TextDecoder().decode(result.data);
  expect(html).toContain('background-color:#ffe6cc;color:#004d99">反序</span>');
  expect(html).toContain('background-color:#ffe6cc;color:#004d99">正序!字</span>');
  expect(html).toContain('background-color:#ffaa00">底色</span>');
  expect(html).not.toContain('background-color:url');
});
