// Natural observations only. Terminal GC/snapshots are deliberately separate inputs.
import fs from 'node:fs';
import path from 'node:path';
import { targets } from './mindmap-fixtures.mjs';
const [root] = process.argv.slice(2);
if (!root) throw Error('Evidence directory required');
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const all = read('natural-memory').filter((r) => r.stage === 'closed-cycle');
const rows = all.slice(targets.trend.discardWarmup);
if (rows.length < 6) throw Error('At least six post-warmup samples required');
const median = (v) => [...v].sort((a, b) => a - b)[Math.ceil(v.length / 2) - 1];
const trend = (values, allowance) => {
  if (values.some((v) => v === null)) return { available: false, reason: 'Missing process sample; no fabricated zero' };
  const first = median(values.slice(0, 3)), last = median(values.slice(-3));
  const mx = (values.length - 1) / 2, my = values.reduce((a, b) => a + b, 0) / values.length;
  return { available: true, firstMedian: first, lastMedian: last, delta: last - first,
    min: Math.min(...values), max: Math.max(...values),
    slopePerCycle: values.reduce((s, y, x) => s + (x - mx) * (y - my), 0) / values.reduce((s, _, x) => s + (x - mx) ** 2, 0),
    ...(allowance === undefined ? {} : { allowance: allowance + first * targets.trend.relativeAllowance,
      withinProposedAllowance: last - first <= allowance + first * targets.trend.relativeAllowance }) };
};
const role = (p) => p.commandLine?.includes('--type=utility')
  ? p.commandLine.match(/--utility-sub-type=([^ ]+)/)?.[1] ?? 'utility'
  : p.commandLine?.match(/--type=([^ ]+)/)?.[1] ?? (p.exe?.endsWith('mosaicmind.exe') ? 'native' : 'browser');
const identities = new Map();
for (const r of rows) for (const p of r.processes) if (p.available) identities.set(p.pid + ':' + p.startedAt, p);
const result = {
  evidence: root, cycles: all.length, discardedWarmup: targets.trend.discardWarmup,
  sampledElapsedMs: all.at(-1).elapsedMs ?? null, forcedGC: false,
  jsMiB: trend(rows.map((r) => r.heap.usedSize / 1048576), targets.trend.jsAllowanceMiB),
  allProcessPrivateMiB: trend(rows.map((r) => r.processes.some((p) => !p.available) ? null
    : r.processes.reduce((s, p) => s + p.privateBytes, 0) / 1048576), targets.trend.processAllowanceMiB),
  processes: [...identities.values()].map((identity) => {
    const samples = rows.map((r) => r.processes.find((p) => p.available && p.pid === identity.pid && p.startedAt === identity.startedAt));
    return { role: role(identity), pid: identity.pid, startedAt: identity.startedAt, samples: samples.filter(Boolean).length,
      privateMiB: trend(samples.map((p) => p ? p.privateBytes / 1048576 : null)),
      workingSetMiB: trend(samples.map((p) => p ? p.workingSet / 1048576 : null)) };
  }),
  domNodes: trend(rows.map((r) => r.domCounters.nodes)),
  domListeners: trend(rows.map((r) => r.domCounters.jsEventListeners)),
  mountedDom: trend(rows.map((r) => r.dom.all)),
  activeWorkers: rows.map((r) => r.workers.active),
  activeUrls: rows.map((r) => r.urls?.active ?? null),
  unavailableProcesses: rows.flatMap((r) => r.processes.filter((p) => !p.available)),
  limitation: 'MiB are process private allocation/working set and JS heap observations, not exclusive physical RAM or proof of no leak. Session history is retained normally. No terminal GC data enters these trends.',
};
fs.writeFileSync(path.join(root, 'natural-summary.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
