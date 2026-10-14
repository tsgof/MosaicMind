import { describe, expect, it } from 'vitest';
import { IncrementalSha256 } from './sha256';

describe('IncrementalSha256', () => {
  it('matches the standard empty input vector', () => {
    const hash = new IncrementalSha256();
    expect(hash.digest()).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('supports updates split at arbitrary chunk boundaries', () => {
    const hash = new IncrementalSha256();
    hash.update(new TextEncoder().encode('a'));
    hash.update(new TextEncoder().encode('b'));
    hash.update(new TextEncoder().encode('c'));
    expect(hash.digest()).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
