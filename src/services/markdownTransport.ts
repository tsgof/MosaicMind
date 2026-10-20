import type { MarkdownAnalysis } from './markdownPipeline';

// Parser output is a JSON data tree. Sending one string avoids WebView's costly
// per-object structured clone of both complete AST and HAST. No nodes/positions
// or reference targets are dropped; complete consumers use the same transport.
export function encodeMarkdownAnalysis(analysis: MarkdownAnalysis): string { return JSON.stringify(analysis); }
export function decodeMarkdownAnalysis(value: string): MarkdownAnalysis { return JSON.parse(value) as MarkdownAnalysis; }

export type MarkdownWorkerMessage = { requestId: number; noteId: string; localVersion: number } &
  ({ analysisJson: string; timings?: Record<string, number> } | { error: string });
