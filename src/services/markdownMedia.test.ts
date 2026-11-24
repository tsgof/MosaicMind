import { expect, it } from 'vitest';
import { resourceReference } from '../domain/resourceReferences';
import { renderMarkdownClipboardHtml } from './markdownHtml';
import { renderMarkdownHtml } from './markdownFormatExport';
import { analyzeMarkdown } from './markdownPipeline';

const receipt = { id: '11111111-1111-4111-8111-111111111111', noteId: '', assetId: '', name: '录音 [1].wav', image: false };

it('persists a media reference in Markdown and still exposes only its destination to bundle export', () => {
  const source = '# 前文\r\n\r\n' + resourceReference({ ...receipt, mediaMime: 'audio/wav' });
  expect(source).toContain('[录音 \\[1\\].wav](mosaicmind-resource:11111111-1111-4111-8111-111111111111 "mosaicmind:media:audio/wav")');
  const analysis = analyzeMarkdown(source);
  expect(analysis.exportTargets?.targets).toHaveLength(1);
  const target = analysis.exportTargets!.targets[0]!;
  expect(source.slice(target.start, target.end)).toBe('mosaicmind-resource:' + receipt.id);
  const exported = renderMarkdownHtml(analysis.tree);
  expect(exported).toContain('录音 [1].wav（音频附件）');
  expect(exported).not.toMatch(/mosaicmind:media:|mosaicmind-resource:|<audio/u);
  expect(renderMarkdownClipboardHtml(analysis.tree)).toContain('录音 [1].wav（音频附件）');
});

it('does not promote normal attachments, remote links or raw HTML into media controls', () => {
  const ordinary = resourceReference(receipt);
  expect(ordinary).not.toContain('mosaicmind:media:');
  const analysis = analyzeMarkdown(`${ordinary}\n\n[remote](https://example.invalid/video.mp4 "mosaicmind:media:video/mp4")\n\n<video src="file:///sample.mp4" autoplay></video>`);
  const exported = renderMarkdownHtml(analysis.tree);
  expect(exported).not.toMatch(/<audio|<video|（视频附件）/u);
  expect(exported).toContain('href="https://example.invalid/video.mp4"');
  expect(exported).toContain('&lt;video');
});
