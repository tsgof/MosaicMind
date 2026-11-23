import { expect, it } from 'vitest';
import { planMarkdownImage, planMarkdownImageReplacement, queryMarkdownImages } from './markdownImages';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { cherryStyle } from '../services/cherryStyles';
import { imagePresentationSchema } from '../domain/markdownImagePresentation';
import { exportTargets } from '../services/markdownExportSource';

const id = '12345678-1234-1234-1234-123456789abc';
const ref = `![图\\] 🧩](mosaicmind-resource:${id} "保留 title")`;
const presentation = { width: '320px', align: 'center' as const };
const apply = (source: string, imageFrom: number, action: Parameters<typeof planMarkdownImage>[0]['action']) => {
  const [patch] = planMarkdownImage({ source, imageFrom, action });
  return source.slice(0, patch!.from) + patch!.insert + source.slice(patch!.to);
};
it('adjusts one exact image and resets its byte-identical original, preserving BOM/CRLF and duplicate instances', () => {
  const source = `\ufeff原文 🧩  \r\n\r\n${ref}\r\n\r\n${ref}\r\n\r\n:unknown[保留]  \r\n`;
  const images = queryMarkdownImages(source); expect(images).toHaveLength(2);
  const changed = apply(source, images[1]!.from, { kind: 'set', presentation });
  expect(changed).toBe(source.slice(0, images[1]!.from) + `:image[${ref}]{width="320px" align="center"}` + source.slice(images[1]!.to));
  expect(queryMarkdownImages(changed)[1]?.presentation).toEqual(presentation);
  expect(apply(changed, images[1]!.from, { kind: 'reset' })).toBe(source);
  expect(apply(changed, images[1]!.from, { kind: 'delete' })).toBe(source.slice(0, images[1]!.from) + source.slice(images[1]!.to));
});
it.each(['![说明][shared]', '![shared][]', '![shared]'])('does not change shared definitions for %s', image => {
  const source = `${image}\n\n![shared]\n\n[shared]: mosaicmind-resource:${id} "title"\n`;
  const changed = apply(source, 0, { kind: 'set', presentation: { width: '50%', align: 'right' } });
  expect(changed).toBe(`:image[${image}]{width="50%" align="right"}` + source.slice(image.length));
  expect(queryMarkdownImages(changed)[1]?.presentation).toEqual({ width: null, align: 'inline' });
  expect(apply(changed, 0, { kind: 'reset' })).toBe(source);
});
it('preserves export resource URL ranges through wrappers', () => {
  const source = apply(ref, 0, { kind: 'set', presentation });
  const targets = exportTargets(analyzeMarkdown(source, 'references').ast, source);
  expect(JSON.stringify(targets)).toContain(`mosaicmind-resource:${id}`);
});
it('preview/export receive bounded, sanitized presentation metadata, no img requests', () => {
  const source = apply(ref, 0, { kind: 'set', presentation });
  const tree = analyzeMarkdown(source).tree;
  const span = tree.children[0];
  expect(JSON.stringify(span)).toContain('dataImageWidth');
  expect(JSON.stringify(span)).not.toContain('tagName":"img');
  expect(cherryStyle({ dataResource: `mosaicmind-resource:${id}`, dataImageWidth: '50%', dataImageAlign: 'right' })).toMatchObject({ width: '50%', marginLeft: 'auto', marginRight: '0' });
  expect(cherryStyle({ dataResource: `mosaicmind-resource:${id}`, dataImageWidth: 'url(file:secret)', dataImageAlign: 'right' })).toEqual({});
});
it('ignores code, front matter, unknown/injected directives and non-managed URLs', () => {
  const source = `---\nimage: ${ref}\n---\n\n\`${ref}\`\n\n\`\`\`md\n${ref}\n\`\`\`\n\n:unknown[${ref}]\n\n:image[${ref}]{width="320px" onclick="alert(1)"}\n\n![x](https://example.com/a.png)\n\n![x](file:///secret.png)`;
  expect(queryMarkdownImages(source)).toEqual([]);
  expect(JSON.stringify(analyzeMarkdown(source).tree)).not.toContain('dataImageWidth');
  expect(() => planMarkdownImage({ source, imageFrom: 0, action: { kind: 'delete' } })).toThrow();
});
it.each(['0px', '4097px', '101%', '1.5px', '-1px', '50%;display:none', '1e3px'])('rejects invalid width %s', width => {
  expect(imagePresentationSchema.safeParse({ width, align: 'center' }).success).toBe(false);
});
it('rejects stale offsets, oversized documents and unchanged plans', () => {
  expect(() => planMarkdownImage({ source: ref, imageFrom: 1, action: { kind: 'delete' } })).toThrow();
  expect(() => planMarkdownImage({ source: ref, imageFrom: 0, action: { kind: 'reset' } })).toThrow();
  expect(() => queryMarkdownImages('x'.repeat(262145))).toThrow();
});

it('replaces one reference image without editing its shared definition, preserving alt, title, width and alignment', () => {
  const source = `\ufeff前言  \r\n\r\n:image[![图\\] &amp; 🧩][shared]]{align="right" width="50%"}\r\n\r\n![shared]\r\n\r\n[shared]: mosaicmind-resource:${id} '"标题" &amp; 值'\r\n`;
  const target = { source, imageFrom: queryMarkdownImages(source)[0]!.from, sessionId: 'session', localVersion: 4, noteId: 'note' };
  const nextId = '12345678-1234-1234-1234-123456789def';
  const receipt = { id: nextId, noteId: 'note', assetId: id, name: 'new.png', image: true };
  const [patch] = planMarkdownImageReplacement(target, receipt);
  const changed = source.slice(0, patch!.from) + patch!.insert + source.slice(patch!.to);
  expect(changed).toBe(source.replace('![图\\] &amp; 🧩][shared]', `![图&#93; &#38; 🧩](mosaicmind-resource:${nextId} "&#34;标题&#34; &#38; 值")`));
  expect(queryMarkdownImages(changed)).toMatchObject([
    { resourceId: nextId, label: '图] & 🧩', presentation: { width: '50%', align: 'right' } }, { resourceId: id, label: 'shared' },
  ]);
  expect(() => planMarkdownImageReplacement(target, { ...receipt, noteId: 'other-note' })).toThrow();
  expect(() => planMarkdownImageReplacement(target, { ...receipt, image: false })).toThrow();
});

it.each(['float-left', 'float-right'] as const)('stores %s as layout metadata without changing the source image or resource URL', align => {
  const source = `\ufeff前言\r\n\r\n${ref}\r\n\r\n文字绕排\r\n\r\n${ref}`;
  const first = queryMarkdownImages(source)[0]!;
  const changed = apply(source, first.from, { kind: 'set', presentation: { width: '40%', align } });
  expect(changed).toBe(source.replace(ref, `:image[${ref}]{width="40%" align="${align}"}`));
  expect(queryMarkdownImages(changed).map(image => [image.resourceId, image.presentation.align])).toEqual([[id, align], [id, 'inline']]);
  expect(JSON.stringify(analyzeMarkdown(changed).tree)).toContain(`"dataImageAlign":"${align}"`);
  expect(apply(changed, first.from, { kind: 'reset' })).toBe(source);
});
