import { describe, expect, it } from 'vitest';
import { assetKindForMime, normalizeWikiLinks, type Asset } from '../domain/library';
import { documentToMarkdown, markdownToDocument } from './markdown';
import { importAsset, type AssetImportRepository } from './assetImporter';

describe('资料闭环基础能力', () => {
  it('识别首批格式并记录旧转换器的已知缺陷（禁止用于源码保存）', () => {
    expect(assetKindForMime('application/pdf', 'paper.pdf')).toBe('pdf');
    expect(assetKindForMime('image/png', 'cover.png')).toBe('image');
    const document = markdownToDocument('# 标题\n\n正文');
    expect(documentToMarkdown(document)).toBe('# 标题\\n正文\\n');
    expect(markdownToDocument('```\n# literal\n```').content[1]?.type).toBe('heading');
    const nested = markdownToDocument('- outer\n  - inner');
    expect(nested.content.map(node => node.type)).toEqual(['bulletList', 'bulletList']);
    expect(documentToMarkdown({ type: 'doc', content: [{ type: 'horizontalRule' }, { type: 'paragraph', content: [{ type: 'text', text: 'bold', marks: [{ type: 'bold' }] }] }] })).toBe('bold\\n');
    expect(normalizeWikiLinks('参见 [[第二篇|说明]]')).toEqual(['第二篇']);
  });

  it('按哈希提示重复导入且分块读取', async () => {
    const records = new Map<string, Asset>(); let reads = 0;
    const repository: AssetImportRepository = {
      findByHash: async (hash: string) => records.get(hash) ?? null,
      create: async (asset) => { const created: Asset = { ...asset, id: crypto.randomUUID(), importedAt: new Date().toISOString(), processingStatus: 'unprocessed', processingError: null, aiAnalysisStatus: 'not_started', folderId: null, favorite: false, noteId: null, deletedAt: null }; records.set(asset.sha256, created); return created; },
      updateStatus: async () => undefined,
    };
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode('a')); controller.enqueue(new TextEncoder().encode('b')); controller.close(); } });
    const first = await importAsset({ name: 'note.md', type: 'text/markdown', stream: () => { reads += 1; return stream; } }, repository);
    const second = await importAsset({ name: 'note.md', type: 'text/markdown', text: async () => 'ab' }, repository);
    expect(first.duplicate).toBe(false); expect(second.duplicate).toBe(true); expect(reads).toBe(1);
  });
});
