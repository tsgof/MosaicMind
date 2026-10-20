import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { splice, push } from './micromarkChunked';

const source = readFileSync(new URL('../../node_modules/micromark-util-chunked/index.js', import.meta.url), 'utf8');
const original = runInNewContext(source.replaceAll('export function', 'function') + '\n({splice,push})') as { splice: typeof splice; push: typeof push };
describe('one-shift large parser event insertions', () => {
  it('matches upstream clamping, fractional offsets and identities across the 10k boundary', () => {
    const input = Array.from({ length: 80 }, (_, id) => ({ id }));
    for (const size of [0, 1, 9999, 10000, 10001, 100000]) {
      const items = Array.from({ length: size }, (_, id) => ({ added: id }));
      for (const start of [-Infinity, -90, -2.5, 0, 4.5, 80, Infinity, NaN]) for (const remove of [0, 3, Infinity, NaN]) {
        const a: object[] = [...input], b = [...a];
        original.splice(a, start, remove, items); splice(b, start, remove, items);
        expect(b.length).toBe(a.length); expect(b.every((item, i) => item === a[i]), `size=${size} start=${start} remove=${remove}`).toBe(true);
      }
    }
  });
  it('preserves sparse input/tail behavior and append return ownership', () => {
    const input = Array<object>(12); input[2] = { id: 2 }; input[10] = { id: 10 };
    const items = Array<object>(20000); items[1] = { inserted: 1 };
    const a = input.slice(), b = input.slice(); original.splice(a, 4, 2, items); splice(b, 4, 2, items);
    expect(b).toEqual(a); expect(Object.keys(b)).toEqual(Object.keys(a));
    const empty: object[] = []; expect(push(empty, items)).toBe(items); expect(empty).toEqual([]);
    const target = [{}]; expect(push(target, items)).toBe(target); expect(target).toHaveLength(20001);
  });
});
