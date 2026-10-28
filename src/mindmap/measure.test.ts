import { describe, expect, it } from 'vitest';
import { MeasurementCache } from './measure';
describe('bounded text measurements', () => {
  it('bounds long keys by bytes, keeps recent hits, and rejects oversized entries', () => {
    const c = new MeasurementCache(600, 3),
      size = { width: 180, height: 44 };
    c.set('a'.repeat(30), size);
    c.set('b'.repeat(30), size);
    c.set('c'.repeat(30), size);
    c.get('a'.repeat(30));
    c.set('d'.repeat(30), size);
    expect(c.get('b'.repeat(30))).toBeUndefined();
    expect(c.get('a'.repeat(30))).toEqual(size);
    expect(c.bytes).toBeLessThanOrEqual(600);
    c.set('huge'.repeat(1000), size);
    expect(c.size).toBe(3);
    c.set('a'.repeat(30), size);
    expect(c.bytes).toBe(564);
    c.clear();
    expect(c.bytes).toBe(0);
    expect(c.size).toBe(0);
  });
});
