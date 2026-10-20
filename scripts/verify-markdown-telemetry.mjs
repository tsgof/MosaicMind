import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = process.argv[2];
const read = name => JSON.parse(fs.readFileSync(path.join(root, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const raw = read('raw'), ordinary = read('measurement-samples'), preclose = read('measure-renderer-observations');
assert.deepEqual(raw.events, ordinary.events);
assert.deepEqual(raw.workers, ordinary.workers);
assert.deepEqual(raw.longTasks, ordinary.longTasks);
assert.equal(raw.events.filter(e => e.data === 'x' && e.domVerified).length, raw.input.length);
const phases = ['soak', 'live', 'diagnostics'].map(name => ({ name, ...read(name + '-observations') }));
for (let i = 1; i < phases.length; i++) assert.ok(phases[i].start >= phases[i - 1].end);
for (const phase of phases) for (const event of phase.events) assert.ok(event.start >= phase.start && event.start <= phase.end);
const input = raw.events.concat(...phases.map(p => p.events));
assert.equal(new Set(input.map(e => e.start)).size, input.length);
assert.equal(input.length, preclose.inputFrames.length);
assert.equal(raw.longTasks.length + phases.reduce((n, p) => n + p.longTasks.length, 0), preclose.longTasks.length);
assert.equal(raw.workers.length + phases.reduce((n, p) => n + p.workers.length, 0), preclose.workers.length);
if (raw.requests) {
  assert.deepEqual(raw.requests, ordinary.requests);
  const requests = raw.requests.concat(...phases.map(p => p.requests??[]));
  assert.equal(requests.length, preclose.requests.length);
  assert.ok(requests.length > 0);
  assert.ok(requests.every(r => Number.isFinite(r.time) && r.before && !('source' in r) && !('analysis' in r)));
}
assert.ok(preclose.inputFrames.every(e => Number.isFinite(e.frame)));
for (const run of ['measure', 'restart']) {
  assert.equal(read(run + '-process').normalClose, true);
  assert.equal(read(run + '-physical').passed, true);
  const trace = read(run + '-close-trace');
  assert.ok(trace.disconnected && trace.stages.some(e => e.stage === 'destroy'));
}
console.log(JSON.stringify({ passed: true, ordinary: { input: raw.events.length, workers: raw.workers.length, longTasks: raw.longTasks.length }, phases: phases.map(p => ({ name: p.name, input: p.events.length, workers: p.workers.length, longTasks: p.longTasks.length })), preclose: { input: preclose.inputFrames.length, workers: preclose.workers.length, longTasks: preclose.longTasks.length } }));
