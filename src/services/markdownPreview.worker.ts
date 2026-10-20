import { analyzeMarkdown, type MarkdownParseRequest } from './markdownPipeline';
import { encodeMarkdownAnalysis } from './markdownTransport';

self.onmessage = (event: MessageEvent<MarkdownParseRequest & { requestId: number }>) => {
  const { requestId, noteId, localVersion, source, purpose } = event.data;
  try {
    const analysis = analyzeMarkdown(source, purpose);
    const start = performance.now(), analysisJson = encodeMarkdownAnalysis(analysis);
    self.postMessage({ requestId, noteId, localVersion, analysisJson, timings: { ...analysis.timings, serializeMs: performance.now() - start } });
  } catch (error) {
    self.postMessage({ requestId, noteId, localVersion, error: error instanceof Error ? error.message : String(error) });
  }
};
