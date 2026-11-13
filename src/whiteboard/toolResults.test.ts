import { expect, it } from 'vitest';
import { boardToolOutput } from './tool';

it('rejects unverifiable success payloads and malformed save receipts at the tool boundary', () => {
  const envelope = { version: 1, correlationId: crypto.randomUUID(), operationId: crypto.randomUUID(), state: 'committed', error: null };
  expect(boardToolOutput.safeParse({ ...envelope, data: { arbitrarySuccess: 'without a defined result' } }).success).toBe(false);
  expect(boardToolOutput.safeParse({ ...envelope, data: { receipt: { documentId: crypto.randomUUID(), revision: 'unverified' } } }).success).toBe(false);
});
