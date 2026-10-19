import { analyzeMarkdown, type MarkdownParseRequest } from './markdownPipeline';

self.onmessage = (event: MessageEvent<MarkdownParseRequest & { requestId: number }>) => {
  const { requestId, noteId, localVersion, source, purpose } = event.data;
  try {
    const analysis = analyzeMarkdown(source, purpose);
    self.postMessage({ requestId, noteId, localVersion, analysis, timings: analysis.timings });
  } catch (error) {
    self.postMessage({ requestId, noteId, localVersion, error: error instanceof Error ? error.message : String(error) });
  }
};
