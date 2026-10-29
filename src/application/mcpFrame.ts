import type { ApplicationResult } from './contracts';
export const MCP_FRAME_BYTES = 1024 * 1024;
export function toolContent(result: ApplicationResult) {
  return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null };
}
/** Worst permitted string request ID, including JSON escaping and the NDJSON newline. */
export function toolFrameBytes(result: ApplicationResult) {
  return new TextEncoder().encode(JSON.stringify({ jsonrpc: '2.0', id: '\u0000'.repeat(128), result: toolContent(result) }) + '\n').length;
}
