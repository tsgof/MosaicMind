import { expect, it } from 'vitest';
import { planMarkdownImage, queryMarkdownImages } from './markdownImages';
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
