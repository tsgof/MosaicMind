// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { prepareSearchablePdf } from './searchableMarkdownPdf';

const id = 'ccf9e40c-982c-42c8-a628-5c011ab25a72';
const noteId = '0b218e8b-b8dc-486c-8b70-3d7ec15264f9';
const snapshot = { id, noteId, title: '<script>unsafe</script>', source: '' };

it('asks only for unique managed image IDs scoped to the frozen note and degrades unauthorized and external images', async () => {
  const source = `# 中文检索\n\n![受管](mosaicmind-resource:${id}) ![重复][img] [附件](mosaicmind-resource:${id})\n\n![远程](https://example.test/a.png) ![路径](../private.png)\n\n[img]: mosaicmind-resource:${id}\n\n<img src="file:///secret.png" onerror="alert(1)">`;
  const read = vi.fn().mockRejectedValue(new Error('not authorized'));
  const { html, omitted } = await prepareSearchablePdf({ ...snapshot, source }, read);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  expect(read).toHaveBeenCalledExactlyOnceWith(noteId, id);
  expect(doc.querySelector('h1')?.textContent).toBe('中文检索');
  expect(doc.querySelectorAll('h1')).toHaveLength(1);
  expect(doc.querySelectorAll('.md-image-placeholder')).toHaveLength(4);
  expect(doc.querySelector('img,script')).toBeNull();
  expect(doc.querySelector('[onerror], [src]')).toBeNull();
  expect(doc.querySelector('code')?.textContent).toContain('<img src=');
  expect(omitted).toBe(4);
});

it('an already cancelled job reads no images and generates no print markup', async () => {
  const read = vi.fn();
  await expect(prepareSearchablePdf({ ...snapshot, source: `![受管](mosaicmind-resource:${id})` }, read, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  expect(read).not.toHaveBeenCalled();
});
