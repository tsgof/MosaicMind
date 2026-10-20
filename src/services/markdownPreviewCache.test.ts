import { describe, expect, it } from 'vitest';
import type { Root } from 'hast';
import { previewCacheLimits, previewSignatures } from './markdownPreviewCache';
import { analyzeMarkdown } from './markdownPipeline';

describe('bounded preview signature metadata with complete semantics', () => {
  it('stops signing after the actual cache entry budget without dropping nodes', () => {
    const source = 'paragraph **bold**\n\n'.repeat(3000) + '[uses][last]\n\n[last]: https://example.com\n';
    const full = analyzeMarkdown(source), references = analyzeMarkdown(source, 'references');
    expect(full.ast).toEqual(references.ast);
    expect(full.exportTargets).toEqual(references.exportTargets);
    expect(full.tree.children.filter(n => n.type === 'element')).toHaveLength(3001);
    expect(full.previewKeys).toHaveLength(full.tree.children.length);
    expect(full.previewKeys?.filter(Boolean)).toHaveLength(previewCacheLimits.entries);
    expect(full.previewKeys?.at(-1)).toBe('');
    expect(full.tree.children.at(-1)).toMatchObject({ tagName: 'p', children: [{ tagName: 'a', properties: { href: 'https://example.com' } }] });
  });
  it('skips a huge signature and still signs later small nodes with exact collision-free keys', () => {
    const huge = { type: 'text' as const, value: '字'.repeat(previewCacheLimits.bytes / 2) };
    const small = { type: 'text' as const, value: 'after 🧩 e\u0301' };
    const tree: Root = { type: 'root', children: [huge, small] };
    expect(previewSignatures(tree)).toEqual(['', JSON.stringify(small)]);
    expect(tree.children).toEqual([huge, small]);
  });
});
