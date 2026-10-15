import type { AssetKind } from '../domain/library';
import type { SourceSegment } from './schema';

export interface ExtractionInput { assetId: string; kind: AssetKind; bytes?: Uint8Array; text?: string; mimeType?: string; fileName?: string; }
export interface ExtractionProvider { ocr(input: { bytes: Uint8Array; mimeType?: string; signal?: AbortSignal }): Promise<string>; transcribe(input: { bytes: Uint8Array; mimeType?: string; fileName?: string; signal?: AbortSignal }): Promise<string | { text: string; segments?: { text: string; startMs: number }[] }>; }
export interface ExtractionOutput { text: string; method: 'text' | 'ocr' | 'transcription'; segments: SourceSegment[]; }

export async function extractMaterial(input: ExtractionInput, provider?: ExtractionProvider, signal?: AbortSignal, progress?: (done: number, total: number) => void): Promise<ExtractionOutput> {
  if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
  if ((input.bytes?.byteLength ?? 0) > 32 * 1024 * 1024) throw new Error('单次分析素材最多 32 MiB。');
  let text = ''; let method: ExtractionOutput['method'] = 'text'; const segments: SourceSegment[] = [];
  const metadata = { ...(input.mimeType ? { mimeType: input.mimeType } : {}), ...(signal ? { signal } : {}) };
  if (input.text !== undefined) text = input.text;
  else if (input.kind === 'text' || input.kind === 'markdown' || input.kind === 'url') text = new TextDecoder('utf-8', { fatal: true }).decode(input.bytes ?? new Uint8Array());
  else if (input.kind === 'image') {
    if (!provider || !input.bytes) throw new Error('图片素材需要配置 OCR Provider。');
    text = await provider.ocr({ bytes: input.bytes, ...metadata }); method = 'ocr';
  } else if (input.kind === 'audio') {
    if (!provider || !input.bytes) throw new Error('音频素材需要配置语音转写 Provider。');
    const raw = await provider.transcribe({ bytes: input.bytes, ...metadata, ...(input.fileName ? { fileName: input.fileName } : {}) });
    const output = typeof raw === 'string' ? { text: raw } : raw;
    text = output.text; method = 'transcription';
    let cursor = 0;
    for (const item of output.segments ?? []) { const start = text.indexOf(item.text, cursor); if (start >= 0 && Number.isFinite(item.startMs) && item.startMs >= 0) { cursor = start + item.text.length; segments.push({ start, end: cursor, timestampMs: item.startMs }); } }
  } else if (input.kind === 'pdf' && input.bytes) {
    const pdfjs = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url'); pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const task = pdfjs.getDocument({ data: input.bytes.slice(), useSystemFonts: true });
    const cancel = () => { void task.destroy(); }; signal?.addEventListener('abort', cancel, { once: true });
    try {
      const document = await task.promise;
      for (let number = 1; number <= document.numPages; number++) {
        if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
        const page = await document.getPage(number); const content = await page.getTextContent();
        let pageText = content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
        if (!pageText) {
          if (!provider) throw new Error(`PDF 第 ${number} 页需要 OCR。`);
          const canvas = window.document.createElement('canvas'); const viewport = page.getViewport({ scale: 1.5 }); canvas.width = viewport.width; canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PDF 页面渲染失败。')), 'image/png'));
          pageText = await provider.ocr({ bytes: new Uint8Array(await blob.arrayBuffer()), mimeType: 'image/png', ...(signal ? { signal } : {}) }); method = 'ocr';
        }
        const start = text.length; text += pageText + '\n'; segments.push({ start, end: text.length, page: number }); progress?.(number, document.numPages); page.cleanup();
      }
    } finally { signal?.removeEventListener('abort', cancel); await task.destroy(); }
  } else throw new Error('素材无法读取。');
  if (!text.trim()) throw new Error('未提取到文本。');
  if (text.length > 100_000) throw new Error('提取文本超过 100,000 字符，请拆分素材。');
  progress?.(1,1);
  return { text, method, segments: segments.length ? segments : [{ start: 0, end: text.length }] };
}
