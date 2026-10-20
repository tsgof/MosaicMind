import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compactDataEvents } from './micromarkDataEvents';

type Token = { type: string; end: { offset: number } };
type Event = [string, Token, { id: number }];
// Execute the installed, untouched upstream resolver as the oracle. Node test
// only; no runtime code generation enters the CSP-restricted production app.
const source = readFileSync(new URL('../../node_modules/micromark/lib/initialize/text.js', import.meta.url), 'utf8');
const resolver = source.match(/function resolveAllText\(events, context\) \{[\s\S]*?return extraResolver \? extraResolver\(events, context\) : events;\n {2}\}/)?.[0];
if (!resolver) throw Error('Review upstream text resolver');
const original = new Function('extraResolver', `return (${resolver})`)(undefined) as (events: Event[]) => Event[];

describe('linear compaction equals upstream text event edits', () => {
  it('retains first event/token/context identities and the exact final position', () => {
    const context = { id: 1 }, a = { type: 'data', end: { offset: 1 } }, b = { type: 'data', end: { offset: 5 } }, stop = { type: 'emphasis', end: { offset: 8 } };
    const events: Event[] = [['enter', a, context], ['exit', a, context], ['enter', b, context], ['exit', b, context], ['enter', stop, context], ['exit', stop, context]];
    const first = events[0], exit = events[1], last = events[4], end = b.end;
    compactDataEvents(events);
    expect(events).toHaveLength(4); expect(events[0]).toBe(first); expect(events[1]).toBe(exit); expect(events[2]).toBe(last); expect(a.end).toBe(end);
  });
  it('matches 500 deterministic paired and irregular event streams without changing any surviving identity', () => {
    let seed = 721;
    const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
    for (let n = 0; n < 500; n++) {
      const events: Event[] = [];
      for (let i = 0, length = next() % 180; i < length; i++) {
        const token = { type: next() % 4 ? 'data' : 'other', end: { offset: i } }, context = { id: i };
        events.push(['enter', token, context]);
        if (n % 3 || next() % 2) events.push(['exit', token, context]);
      }
      const expected = original(structuredClone(events)), references = new Set(events);
      compactDataEvents(events);
      expect(events).toEqual(expected); expect(events.every(event => references.has(event))).toBe(true);
    }
  });
});
