import { z } from 'zod';

export const patchSchema = z.strictObject({
  from: z.number().int().nonnegative(),
  to: z.number().int().nonnegative(),
  expected: z.string().max(262144),
  insert: z.string().max(262144),
});
export type SourcePatch = z.infer<typeof patchSchema>;

export function sourceBoundary(source: string, n: number) {
    if (n < 0 || n > source.length) return false;
    const a = source.charCodeAt(n - 1), b = source.charCodeAt(n);
    return !(a === 13 && b === 10) && !(a >= 0xd800 && a <= 0xdbff && b >= 0xdc00 && b <= 0xdfff);
}

/** Coordinates are UTF-16 offsets in content.source, before any patches in this batch.
 * Never relocate stale text. CRLF and surrogate pairs are indivisible boundaries. */
export function validateSourcePatches(source: string, patches: readonly SourcePatch[]) {
  let end = -1;
  for (const p of patches) {
    if (!sourceBoundary(source, p.from) || !sourceBoundary(source, p.to) || p.to < p.from || p.from <= end || source.slice(p.from, p.to) !== p.expected)
      throw new Error('invalid_patch');
    // Adjacent nonempty ranges are allowed; duplicate insertions at one offset are not.
    end = p.to === p.from ? p.to : p.to - 1;
    if (/\r(?!\n)/u.test(p.insert) || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(p.insert))
      throw new Error('invalid_patch');
  }
}

export interface ExternalMarkdownEditor {
  patch(patches: readonly SourcePatch[]): boolean;
}
