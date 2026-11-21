import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { algorithmCases, longCurrent, longHistorical } from './cherry-history-fixture.mjs';
import { readFileSync, writeFileSync } from 'node:fs';

// The candidate is installed only in the ignored audit runtime, not in the app.
const runtime = new URL('../docs/audit/cherry-history-runtime/', import.meta.url);
const dependency = new URL('node_modules/diff/package.json', runtime);
assert.equal(JSON.parse(readFileSync(dependency, 'utf8')).version, '9.0.0');
const { diffArrays } = createRequire(new URL('package.json', runtime))('diff');

const maxChars = 262_144, maxLines = 6_000, maxEditLength = 192;
function lines(source) {
  const result = [];
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '\r' && source[i] !== '\n') continue;
    if (source[i] === '\r' && source[i + 1] === '\n') i++;
    result.push(source.slice(start, i + 1));
    if (result.length > maxLines) return null;
    start = i + 1;
  }
  if (start < source.length) result.push(source.slice(start));
  return result.length <= maxLines ? result : null;
}
function run(before, after) {
  if (before.length + after.length > maxChars) return { kind: 'character-budget' };
  const a = lines(before), b = lines(after);
  if (!a || !b) return { kind: 'line-budget' };
  const changes = diffArrays(a, b, { maxEditLength, timeout: 100 });
  if (!changes) return { kind: 'search-budget' };
  assert.equal(changes.filter(change => !change.added).flatMap(change => change.value).join(''), before);
  assert.equal(changes.filter(change => !change.removed).flatMap(change => change.value).join(''), after);
  return { kind: 'exact', changes };
}
const samples = [''];
for (let n = 1; n <= 4; n++) for (let bits = 0; bits < 2 ** n; bits++) {
  samples.push(Array.from({ length: n }, (_, bit) => (bits & (1 << bit)) ? 'a' : 'b').join('\n'));
}
for (const before of samples) for (const after of samples) assert.equal(run(before, after).kind, 'exact');
const examples = algorithmCases.map(([name, before, after]) => {
  const result = run(before, after);
  assert.equal(result.kind, 'exact', name);
  return { name, changes: result.changes.filter(change => change.added || change.removed) };
});
const tail = run(longCurrent, longHistorical);
assert.equal(tail.kind, 'exact');
assert.deepEqual(tail.changes.filter(change => change.added || change.removed).flatMap(change => change.value), ['末行被改动', '上下文 5002']);
const hardA = Array.from({ length: 3_000 }, (_, i) => `left ${i}`).join('\n');
const hardB = hardA.replaceAll('left', 'right');
assert.equal(run(hardA, hardB).kind, 'search-budget');
assert.equal(run('x'.repeat(maxChars), 'y').kind, 'character-budget');
assert.equal(run('\n'.repeat(maxLines + 1), '').kind, 'line-budget');
const evidence = { jsdiff: '9.0.0', corpus: samples.length ** 2, mismatches: 0, examples,
  tailEdit: tail.changes.slice(-2), fallbacks: ['search-budget', 'character-budget', 'line-budget'] };
writeFileSync(new URL('candidate-results.json', runtime), JSON.stringify(evidence, null, 2));
console.log('jsdiff 9.0.0: 961 corpus pairs + 7 exact edge fixtures + tail edit + 3 budget fallbacks passed');