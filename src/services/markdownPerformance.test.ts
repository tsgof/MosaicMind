import { describe, expect, it } from 'vitest';
import { analyzeMarkdown } from './markdownPipeline';
import { encodeMarkdownAnalysis, decodeMarkdownAnalysis } from './markdownTransport';
describe('complete reference analysis independent of preview rendering', () => {
  it('keeps a long fenced block complete as plain text when highlighting would exceed its budget', () => {
    const code = 'const 中文 = 1;\n'.repeat(3000), source = '```ts\n' + code + '```\n';
    const analysis = analyzeMarkdown(source);
    const pre = analysis.tree.children[0];
    expect(pre?.type).toBe('element');
    if (pre?.type === 'element') {
      const node = pre.children[0];
      expect(node?.type).toBe('element');
      if (node?.type === 'element') expect(node.children).toEqual([{ type: 'text', value: code.replace(/\n$/, '') }]);
    }
    expect(analysis.ast.children[0]).toMatchObject({ type: 'code', value: code.replace(/\n$/, '') });
  });
  it.each(['\uFEFF# 中文 🧩 e\u0301  \r\n\r\n![图](mosaicmind-resource:00000000-0000-4000-8000-000000000001)\r\n', '---\nname: 原文\n---\n\n[x][ref]\n\n[ref]: <https://example.com/a>\n\n```ts\nconst x = "# 保留";\n```\n', '<script>never()</script>\n\n[^x]\n\n[^x]: 原文  \n'])('retains the full AST and exact source offsets: %j', source => {
    const full = analyzeMarkdown(source), references = analyzeMarkdown(source, 'references');
    expect(decodeMarkdownAnalysis(encodeMarkdownAnalysis(full))).toEqual(full);
    expect(decodeMarkdownAnalysis(encodeMarkdownAnalysis(references))).toEqual(references);
    expect(references.ast).toEqual(full.ast); expect(references.exportTargets).toEqual(full.exportTargets);
    expect(references.tree.children).toEqual([]); expect(full.previewKeys).toHaveLength(full.tree.children.length);
    expect(full.previewKeys).toEqual(full.tree.children.map(node => JSON.stringify(node)));
  });
});
