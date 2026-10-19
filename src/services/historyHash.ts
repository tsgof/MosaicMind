import { IncrementalSha256 } from './sha256';
import { decodeNoteContent } from '../domain/noteContent';

// v1 hashes the exact stored content JSON (including escaping/key order), NOT normalized
// Markdown or a JSON reserialization. Domain + u32 BE byte lengths frame every UTF-8 field.
// Title is excluded from contentHash and included in snapshotHash. No deduplication uses hashes.
export function framedHash(domain: string, ...fields: string[]): string {
  const hash = new IncrementalSha256();
  for (const field of [domain, ...fields]) {
    const bytes = new TextEncoder().encode(field),
      size = new Uint8Array(4);
    new DataView(size.buffer).setUint32(0, bytes.length, false);
    hash.update(size);
    hash.update(bytes);
  }
  return hash.digest();
}
export function historyHashes(title: string, raw: string) {
  decodeNoteContent(raw); // Unknown/corrupt content never receives a valid hash.
  return {
    contentHash: framedHash('mosaicmind.content-json.v1', raw),
    snapshotHash: framedHash('mosaicmind.snapshot.v1', title, raw),
  };
}
