import { describe, expect, it } from 'vitest';
import { decodeBackup, encodeBackup } from './backup';

describe('backup validation', () => {
  it('round trips empty data and rejects corrupt, unsupported or credential-bearing payloads', async () => {
    const encoded = await encodeBackup([]);
    expect((await decodeBackup(encoded)).notes).toEqual([]);
    await expect(decodeBackup(encoded.replace('mosaicmind-notes', 'other'))).rejects.toMatchObject({ kind: 'invalid' });
    for (const extra of [{ version: 2 }, { apiKey: 'must-not-be-restored' }]) {
      const payload = JSON.stringify({ format: 'mosaicmind-notes', version: 1, createdAt: new Date().toISOString(), notes: [], ...extra });
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      await expect(decodeBackup(JSON.stringify({ payload, sha256 }))).rejects.toMatchObject({ kind: 'invalid' });
    }
  });
});
