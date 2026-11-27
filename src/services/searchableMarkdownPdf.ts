import { invoke } from '@tauri-apps/api/core';
import type { Root, Nodes } from 'hast';
import { resourceId } from '../domain/resourceReferences';
import { markdownPrintHtml } from './markdownFormatExport';
import { analyzeMarkdown } from './markdownPipeline';
import { readManagedImage } from './resourceResolver';

export type PdfSnapshot = Readonly<{ id: string; noteId: string; source: string; title: string; keepTableLayout?: boolean }>;
const imageByteLimit = 8 * 1024 * 1024;
const imageCountLimit = 20;

async function loadPdfImages(tree: Root, noteId: string, read: typeof readManagedImage, signal?: AbortSignal) {
  const ids = new Map<string, number>();
  let omitted = 0;
  const visit = (node: Nodes) => {
    if (node.type === 'element' && Array.isArray(node.properties.className) && node.properties.className.includes('md-image-placeholder')) {
      const id = typeof node.properties.dataResource === 'string' && resourceId(node.properties.dataResource);
      if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
      else omitted++;
    }
    if ('children' in node) node.children.forEach(visit);
  };
  visit(tree);
  const images = new Map<string, string>();
  let bytes = 0;
  for (const [index, [id, count]] of [...ids].entries()) {
    signal?.throwIfAborted();
    if (index >= imageCountLimit || bytes >= imageByteLimit) { omitted += count; continue; }
    try {
      const image = await read(noteId, id);
      signal?.throwIfAborted();
      if (!['image/png', 'image/jpeg'].includes(image.mime) || !image.bytes.length || bytes + image.bytes.length * count > imageByteLimit) {
        omitted += count;
        continue;
      }
      const data = Uint8Array.from(image.bytes);
      const blob = new Blob([data], { type: image.mime });
      const bitmap = await createImageBitmap(blob);
      bitmap.close();
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('图片编码失败。'));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      images.set(id, url);
      bytes += data.length * count;
    } catch {
      omitted += count;
    }
  }
  signal?.throwIfAborted();
  return { images, omitted };
}

export async function prepareSearchablePdf(snapshot: PdfSnapshot, read: typeof readManagedImage, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const analysis = analyzeMarkdown(snapshot.source, snapshot.keepTableLayout ? undefined : 'flat-tables');
  const { images, omitted } = await loadPdfImages(analysis.tree, snapshot.noteId, read, signal);
  const hasHeading = analysis.ast.children.some(node => node.type === 'heading' && node.depth === 1);
  const html = await markdownPrintHtml(analysis.tree, snapshot.title, hasHeading, images, signal, snapshot.noteId);
  return { html, omitted };
}

export async function exportSearchablePdf(snapshot: PdfSnapshot, signal: AbortSignal, printing: () => void) {
  const { html, omitted } = await prepareSearchablePdf(snapshot, readManagedImage, signal);
  signal.throwIfAborted();
  printing();
  const cancel = () => { void invoke('cancel_markdown_pdf', { id: snapshot.id }).catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const result = await invoke<ArrayBuffer>('render_markdown_pdf', { id: snapshot.id, html });
    signal.throwIfAborted();
    return { format: 'pdf', data: new Uint8Array(result), omitted } as const;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
