import { expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { packResult, unpackResult } from './operationPacking';
it('losslessly roundtrips terminal metadata with Unicode and original receipt strings', async () => {
  const original = JSON.stringify({ receipt: { operationId: crypto.randomUUID(), requestHash: 'a'.repeat(64) }, source: '文🧩é\r\n'.repeat(3000) });
  const packed = await packResult(original); expect(packed).not.toBeNull(); expect(packed!.length).toBeLessThan(new TextEncoder().encode(original).length);
  expect(await unpackResult(packed!)).toBe(original);
});
it('rejects corrupted gzip and bounds decompression, retaining oversized uncompressed data', async () => {
  await expect(unpackResult(btoa('not gzip'))).rejects.toThrow();
  const bomb = gzipSync('x'.repeat(128 * 1024 + 1)).toString('base64'); await expect(unpackResult(bomb)).rejects.toThrow('operation_result_limit');
  expect(await packResult('x'.repeat(128 * 1024 + 1))).toBeNull();
});
