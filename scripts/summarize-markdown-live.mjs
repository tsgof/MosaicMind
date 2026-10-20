import fs from 'node:fs';
import path from 'node:path';
const [before, after, target, soakRoot] = process.argv.slice(2);
if (!before || !after || !target) throw Error('baseline-directory after-directory output.json [soak-directory] required');
const read = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const stats = a => { const sorted = a.toSorted((a, b) => a - b); return { n: a.length, min: sorted[0] ?? null, p50: sorted[Math.ceil(.5 * a.length) - 1] ?? null, p95: sorted[Math.ceil(.95 * a.length) - 1] ?? null, max: sorted.at(-1) ?? null }; };
function common(root) {
  // Old raw files refreshed Worker/long-task lists after live/soak diagnostics.
  // Their ordinary measurement boundary was already saved separately.
  const raw = read(root, 'measurement-samples'), fixtures = read(root, 'fixtures');
  return { evidence: root, environment: read(root, 'browser-environment'), fixtures: fixtures.map(({ title, characters, utf16, utf8, sha256 }) => ({ title, characters, utf16, utf8, sha256 })),
    input: [...new Set(raw.events.map(e => e.title + ':' + e.channel))].map(group => ({ group,
      hostToSecondRafMs: stats(raw.events.filter(e => e.title + ':' + e.channel === group && e.data === 'x' && e.frame).map(e => e.frame - e.start)),
    })),
    preview: [...new Set(raw.previews.map(e => e.title + ':' + e.channel))].map(group => ({ group, afterDebounceMs: stats(raw.previews.filter(e => e.title + ':' + e.channel === group).map(e => e.afterDebounce)), continuousAfterDebounceMs: stats(raw.roundPreviews.filter(e => e.title + ':' + e.channel === group).map(e => e.afterDebounce)) })),
    open1MiBMs: { first: stats(raw.opens.filter(e => e.title === 'T13-1MiB' && e.kind === 'first-open').map(e => e.ms)), warm: stats(raw.opens.filter(e => e.title === 'T13-1MiB' && e.kind === 'reopen').map(e => e.ms)) },
    longTasks: stats(raw.longTasks.map(e => e.duration)), failures: raw.failures,
    lifecycle: Object.fromEntries(['measure', 'restart'].map(phase => { const p = read(root, phase + '-process'); return [phase, { normalClose: p.normalClose, exitCode: p.exitCode }]; })),
  };
}
const live = read(after, 'live-results'), machine = read(after, 'machine');
const result = { clock: 'host beforeinput to second rAF via renderer performance.now; nearest-rank, no removed samples; projection time excludes CM parse/layout; full preview excludes only fixed 150ms debounce',
  machine: { cpu: machine.cpu, os: machine.os, power: machine.power }, baseline: common(before), after: common(after),
  live: { environment: live.environment, checks: { passed: live.checks.filter(c => c.pass).length, failed: live.checks.filter(c => !c.pass) },
    groups: live.samples.map(s => ({ size: s.size, shape: s.shape, fixture: s.fixture, hostToSecondRafMs: stats(s.events.map(e => e.frame - e.start)), projectionBuildMs: stats(s.projectionBuildMs),
      fullAnalysisAfterDebounceMs: s.derivedSettle ? s.derivedSettle.time - s.events.at(-1).start - 150 : null,
      completeConsumer: s.completeConsumer,
      domIncludingDetached: s.dom, renderer: { ...s.renderer, longTasks: undefined, longTasksMs: stats((s.renderer.longTasks ?? []).map(t => t.duration)) }, heap: s.metrics.metrics.find(m => m.name === 'JSHeapUsedSize')?.value,
    })), failures: live.failures, scrollAnchor: live.scrollAnchor, endState: live.endState,
  },
};
result.hardGates = { input100k: result.after.input.filter(g => g.group.startsWith('T13-100k:')).every(g => g.hostToSecondRafMs.p95 <= 50), preview100k: result.after.preview.filter(g => g.group.startsWith('T13-100k:')).every(g => g.afterDebounceMs.p95 <= 300), first1MiB: result.after.open1MiBMs.first.max <= 2000, warm1MiB: result.after.open1MiBMs.warm.max <= 700 };
if (soakRoot) {
  const soak = read(soakRoot, 'soak'), raw = read(soakRoot, 'raw');
  const memory = raw.memory.map(s => ({ cycle: s.cycle, elapsed: s.elapsed, heap: s.metrics.metrics.find(m => m.name === 'JSHeapUsedSize')?.value, activeElements: s.renderer.activeElements, activeEditorElements: s.renderer.activeEditorElements, workers: s.renderer.live, urls: s.renderer.urls, previewCache: s.renderer.previewCache,
    processTree: { count: s.processRows?.length ?? 0, unavailable: (s.processRows??[]).filter(p=>p.privateBytes===null), privateBytes: s.processRows?.every(p=>Number.isFinite(p.privateBytes)) ? s.processRows.reduce((n,p)=>n+p.privateBytes,0) : null, workingSet: s.processRows?.every(p=>Number.isFinite(p.workingSet)) ? s.processRows.reduce((n,p)=>n+p.workingSet,0) : null },
  }));
  result.soak = { evidence: soakRoot, startedAt: soak.startedAt, finishedAt: soak.finishedAt, elapsedMs: soak.elapsedMs, cycles: soak.cycles, counts: soak.counts, forcedGC: soak.forcedGC, memoryScope: 'heap is the renderer JS isolate only; processTree sums separately measured app and descendant processes, not a JS heap or leak claim',
    memory: { n: memory.length, first: memory[0], last: memory.at(-1), heapBytes: stats(memory.map(s => s.heap)), activeElements: stats(memory.map(s => s.activeElements)), activeEditorElements: stats(memory.map(s => s.activeEditorElements)), privateBytes: stats(memory.map(s => s.processTree.privateBytes).filter(Number.isFinite)), workingSet: stats(memory.map(s => s.processTree.workingSet).filter(Number.isFinite)), unavailableProcessSamples: memory.filter(s=>s.processTree.unavailable.length), workerCounts: [...new Set(memory.map(s => s.workers))], maxOutstandingUrls: Math.max(...memory.map(s => s.urls.created - s.urls.revoked)), previewCacheEntries: stats(memory.flatMap(s => s.previewCache.map(c => c.entries))), previewCacheBytes: stats(memory.flatMap(s => s.previewCache.map(c => c.bytes))) }, failures: raw.failures,
    lifecycle: Object.fromEntries(['measure', 'restart'].map(phase => { const filename = phase + '-process'; if (!fs.existsSync(path.join(soakRoot, filename + '.json'))) return [phase, { normalClose: false, notCompleted: true }]; const p = read(soakRoot, filename); return [phase, { normalClose: p.normalClose, exitCode: p.exitCode }]; })),
  };
}
fs.writeFileSync(target, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ gates: result.hardGates, live: result.live.groups.length, checks: result.live.checks }));
