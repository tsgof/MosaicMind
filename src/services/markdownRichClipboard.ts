import { renderMarkdownClipboardHtml } from './markdownHtml';
import { createMarkdownAnalyzer } from './markdownPreviewClient';
import type { MarkdownParseRequest } from './markdownPipeline';

export const richCopySourceLimit = 262_144;
const htmlLimit = 2_097_152;
const timeoutMs = 12_000;

/** One explicit action writes one item with both representations of one draft.
 * Passing the HTML promise into ClipboardItem retains the click's activation. */
export async function writeRichMarkdownClipboard(snapshot: MarkdownParseRequest, stillOpen: () => boolean, signal: AbortSignal): Promise<void> {
  if (snapshot.source.length > richCopySourceLimit) throw new Error('正文过长，请使用文档导出。');
  if (!snapshot.source.trim()) throw new Error('没有可复制的正文。');
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined' || ClipboardItem.supports?.('text/html') === false)
    throw new Error('当前环境不支持写入富文本剪贴板。');
  const job = new AbortController();
  const forward = () => job.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort', forward, { once: true });
  let preparationError: unknown;
  const html = Promise.resolve().then(async () => {
    if (job.signal.aborted || !stillOpen()) throw new Error('文档已切换，请重新复制。');
    const analyzer = createMarkdownAnalyzer();
    let stopped = false;
    const stop = () => { if (!stopped) { stopped = true; analyzer.dispose(); } };
    job.signal.addEventListener('abort', stop, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    try {
      const parsed = await analyzer.analyze(snapshot);
      if (job.signal.aborted || !stillOpen()) throw new Error('文档已切换，请重新复制。');
      const content = renderMarkdownClipboardHtml(parsed.analysis.tree);
      if (content.length > htmlLimit) throw new Error('富文本输出过大，请使用文档导出。');
      return new Blob([content], { type: 'text/html' });
    } catch (error) {
      if (timedOut) throw new Error('生成富文本超时。', { cause: error });
      throw error;
    } finally {
      clearTimeout(timer);
      job.signal.removeEventListener('abort', stop);
      stop();
    }
  }).catch(error => { preparationError = error; throw error; });
  // The browser may reject without consuming the promised representation.
  void html.catch(() => {});
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([snapshot.source], { type: 'text/plain' }), 'text/html': html,
    })]);
  } catch (error) {
    throw preparationError ?? error;
  } finally {
    signal.removeEventListener('abort', forward);
    job.abort();
  }
}
