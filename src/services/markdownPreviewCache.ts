import type { Root } from 'hast';

export const previewCacheLimits = { entries: 2048, bytes: 4 * 1024 * 1024 } as const;

/** Signatures are cache metadata, not document nodes. Never serialize signatures
 * that the renderer cannot retain. The COMPLETE HAST still crosses the Worker
 * boundary and every child still renders, including over-budget children. */
export function previewSignatures(tree: Root): string[] {
  let entries = 0, bytes = 0;
  return tree.children.map((node, index) => {
    if (entries === previewCacheLimits.entries) return '';
    const signature = JSON.stringify(node);
    const size = (String(index).length + 1 + signature.length) * 2;
    if (bytes + size > previewCacheLimits.bytes) return '';
    entries++; bytes += size;
    return signature;
  });
}
