/** Lossless terminal-result storage only. Never used for transport or diagnostics. */
const MAX_RESULT_BYTES = 128 * 1024;
async function transform(bytes: Uint8Array<ArrayBuffer>, decompress: boolean) {
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({ start(controller) { controller.enqueue(bytes); controller.close(); } });
  const stream = decompress ? source.pipeThrough(new DecompressionStream('gzip')) : source.pipeThrough(new CompressionStream('gzip'));
  const reader = stream.getReader(); const parts: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const next = await reader.read(); if (next.done) break;
      size += next.value.length;
      // A bounded input may grow slightly when gzip cannot compress it.
      if (size > MAX_RESULT_BYTES + (decompress ? 0 : 1024)) throw Error('operation_result_limit');
      parts.push(next.value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  const result = new Uint8Array(size); let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}
export async function packResult(text: string): Promise<string | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > MAX_RESULT_BYTES) return null;
  const compressed = await transform(bytes, false);
  let binary = ''; for (const byte of compressed) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export async function unpackResult(packed: string) {
  if (packed.length > MAX_RESULT_BYTES * 2) throw Error('operation_result_limit');
  const binary = atob(packed), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(await transform(bytes, true));
}
