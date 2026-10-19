import { describe, expect, it } from 'vitest';
import { analyzeMarkdown } from './markdownPipeline';
describe('complete reference analysis independent of preview rendering', () => {
  it.each(['\uFEFF# 中文 🧩 e\u0301  \r\n\r\n![图](mosaicmind-resource:00000000-0000-4000-8000-000000000001)\r\n', '---\nname: 原文\n---\n\n[x][ref]\n\n[ref]: <https://example.com/a>\n\n```ts\nconst x = "# 保留";\n```\n', '<script>never()</script>\n\n[^x]\n\n[^x]: 原文  \n'])('retains the full AST and exact source offsets: %j', source => {
    const full = analyzeMarkdown(source), references = analyzeMarkdown(source, 'references');
    expect(references.ast).toEqual(full.ast); expect(references.exportTargets).toEqual(full.exportTargets);
    expect(references.tree.children).toEqual([]); expect(full.previewKeys).toHaveLength(full.tree.children.length);
    expect(full.previewKeys).toEqual(full.tree.children.map(node => JSON.stringify(node)));
  });
});
