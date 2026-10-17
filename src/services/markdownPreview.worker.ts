import { analyzeMarkdown, type MarkdownParseRequest } from './markdownPipeline';

self.onmessage = (event: MessageEvent<MarkdownParseRequest & { requestId: number }>) => {
  const { requestId, noteId, localVersion, source } = event.data;
  try {
    self.postMessage({ requestId, noteId, localVersion, analysis: analyzeMarkdown(source) });
  } catch (error) {
    self.postMessage({ requestId, noteId, localVersion, error: error instanceof Error ? error.message : String(error) });
  }
};
