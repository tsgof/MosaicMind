import { strFromU8, unzipSync } from 'fflate';
import { convertMarkdownExport } from '../services/markdownFormatExport';
import { describe, expect, it } from 'vitest';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { planMermaidLayout } from './markdownMermaidLayout';
import { defaultMermaidLayout, parseMermaidLayout } from '../domain/mermaidLayout';

const layout = { width: '50%', align: 'right' } as const;
const info = 'mm-width=50% mm-align=right';
const chart = '~~~~ MERMAID  \r\ngraph TD\r\nA --> B\r\n~~~~';
const apply = (source: string, from: number, value = layout as Parameters<typeof planMermaidLayout>[2]) => {
  const patch = planMermaidLayout(source, from, value);
  return patch ? source.slice(0, patch.from) + patch.insert + source.slice(patch.to) : source;
};

describe('Mermaid layout', () => {
  it('only writes the selected info string and resets without touching CRLF or trailing spaces', () => {
    const input = '# 前言🧩\r\n\r\n' + chart + '\r\n\r\n' + chart + '\r\n';
    const from = input.lastIndexOf('~~~~ MERMAID');
    const after = apply(input, from);
    expect(after).toEqual(input.slice(0, from) + chart.replace('MERMAID  ', `MERMAID ${info}  `) + '\r\n');
    expect(planMermaidLayout(after, from, layout)).toBeNull();
    expect(apply(after, from, defaultMermaidLayout)).toEqual(input);
    const plain = analyzeMarkdown(input).ast.children[2];
    const analyzed = analyzeMarkdown(after), styled = analyzed.ast.children[2];
    expect(analyzed.tree.children.find(node => 'position' in node && node.position?.start.offset === from)).toMatchObject({ properties: { dataMermaidLayout: info } });
    expect(styled).toMatchObject({ type: 'code', lang: 'MERMAID', meta: info + '  ' });
    if (plain?.type !== 'code' || styled?.type !== 'code') throw new Error('missing diagram');
    expect(styled.value).toBe(plain.value);
  });
  it.each([
    '```mermaid {width=300}\ngraph TD\nA --> B\n```', '```mermaid\ngraph TD\nA --> B',
    '> ```mermaid\n> graph TD\n> A --> B\n> ```', ' ```mermaid\ngraph TD\nA --> B\n```',
    '```javascript\ngraph TD\nA --> B\n```', '```mermaid mm-width=expression(x) mm-align=right\ngraph TD\nA --> B\n```',
  ])('does not allow overriding ambiguous or foreign fences (%s)', source => {
    expect(() => planMermaidLayout(source, source.indexOf('```'), layout)).toThrow();
  });
  it('keeps diagram source as code in Word without copying host-only metadata', async () => {
    const source = apply(chart, 0, { ...layout, height: 240 });
    const doc = await convertMarkdownExport(source, '', 'docx');
    const xml = strFromU8(unzipSync(doc.data)['word/document.xml']!);
    expect(xml).toContain('graph TD');
    expect(xml).toContain('A --&gt; B');
    expect(xml).not.toContain('mm-width');
    expect(xml).not.toContain('mm-height');
  });
  it('adds or clears only the bounded height while retaining legacy width and alignment', () => {
    const original = apply(chart, 0);
    const height = { ...layout, height: 240 };
    const updated = apply(original, 0, height);
    expect(updated).toBe(original.replace(info, info + ' mm-height=240px'));
    expect(parseMermaidLayout(info + ' mm-height=240px')).toEqual(height);
    expect(apply(updated, 0, layout)).toBe(original);
    expect(apply(updated, 0, defaultMermaidLayout)).toBe(chart);
    for (const px of [99, 801, 240.5, Infinity, NaN]) expect(() => planMermaidLayout(chart, 0, { ...layout, height: px })).toThrow('不支持');
    for (const bad of ['99px', '801px', '0240px', '50%', '240px;display:none', '240px mm-height=240px']) {
      expect(parseMermaidLayout(`${info} mm-height=${bad}`)).toBeNull();
    }
  });
  it('ignores untrusted layout strings and rejects unsafe layout parameters', () => {
    expect(parseMermaidLayout(info)).toEqual(layout);
    expect(parseMermaidLayout('mm-width=50%;position:fixed mm-align=right')).toBeNull();
    expect(() => planMermaidLayout(chart, 0, { ...layout, width: '200%' as '50%' })).toThrow('不支持');
    expect(analyzeMarkdown('```mermaid other-meta\ngraph TD\nA --> B\n```').tree.children[0]).toMatchObject({ properties: {} });
  });
});
