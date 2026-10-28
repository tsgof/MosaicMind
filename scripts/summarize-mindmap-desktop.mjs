import fs from 'node:fs';
import path from 'node:path';
const [beforePath, afterPath, outPath] = process.argv.slice(2);
if (!beforePath || !afterPath || !outPath) throw Error('before after output paths required');
const read = (root, name) =>
  JSON.parse(fs.readFileSync(path.join(root, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const percentile = (values, p = 0.95) => {
  if (!values?.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1];
};
const median = (values) => percentile(values, 0.5);
const summary = (root) => {
  const targets = read(root, 'targets'),
    manifest = read(root, 'fixture-manifest'),
    memory = read(root, 'natural-memory');
  const measurements = read(root, 'measurements').map((row) => {
    const target = ['large', 'deep'].includes(row.key) ? targets.large : targets.smallMedium;
    const values = {
      coldOpenMs: row.coldOpenMs,
      coldLayoutDisplay: row.coldLayoutDisplay ?? null,
      centerMs: row.centerMs,
      outlineOpenMs: row.outlineOpenMs,
      outlineEndMs: row.outlineEndMs,
      freeLayoutMs: row.freeLayoutMs,
      switchMs: row.switchBackMs ?? null,
      inputP95Ms: percentile(row.samples.input.map((s) => s.ms)),
      confirmMs: row.confirmEditMs,
      addP95Ms: percentile(row.samples.add),
      foldP95Ms: percentile(row.samples.fold),
      undoP95Ms: percentile(row.samples.undo),
      redoP95Ms: percentile(row.samples.redo),
      manualSaveMs: row.manualSaveMs,
      svgMs: row.exportSvgMs,
      pdfWallMs: row.exportPdf.controllerWallMs,
      closeMapMs: row.closeMapMs,
      warmReopenMs: row.warmReopenMs,
      workerP95Ms: percentile(row.workerSamples.map((s) => s.workerMs)),
      longTaskCount: row.longTasks.length,
      longestTaskMs: Math.max(0, ...row.longTasks.map((s) => s.duration)),
      dragWallP95Ms: percentile(row.samples.drag.map((s) => s.controllerWallMs)),
      marqueeWallP95Ms: percentile(row.samples.marquee.map((s) => s.controllerWallMs)),
    };
    const gates = {
      coldOpen: values.coldOpenMs <= target.coldOpenMs,
      switch: values.switchMs === null ? null : values.switchMs <= target.switchMs,
      input: values.inputP95Ms <= target.inputP95Ms,
      confirm: values.confirmMs <= target.actionP95Ms,
      add: values.addP95Ms <= target.actionP95Ms,
      fold: values.foldP95Ms <= target.actionP95Ms,
      undo: values.undoP95Ms <= target.actionP95Ms,
      redo: values.redoP95Ms <= target.actionP95Ms,
      dragWall: values.dragWallP95Ms <= target.actionP95Ms,
      marqueeWall: values.marqueeWallP95Ms <= target.actionP95Ms,
      save: values.manualSaveMs <= target.saveMs,
      svg: values.svgMs <= target.exportMs,
      pdf: row.exportPdf.status === 'generated' && values.pdfWallMs <= target.exportMs,
      close: values.closeMapMs <= target.closeMs,
    };
    return {
      key: row.key,
      values,
      gates,
      target,
      samples: {
        input: row.samples.input.length,
        add: row.samples.add.length,
        fold: row.samples.fold.length,
        undo: row.samples.undo.length,
        redo: row.samples.redo.length,
        drag: row.samples.drag.length,
        marquee: row.samples.marquee.length,
        coldOpen: 1,
        switch: values.switchMs === null ? 0 : 1,
      },
      notes: [
        'Input is CDP insertText, not real IME. Actions are synthetic renderer dispatch. Drag/marquee/PDF include controller/IPC wall time; they are not input-event latency.',
        'P95 uses nearest rank; for fewer than 20 samples it is effectively the maximum. One cold-open observation is not a distribution.',
      ],
    };
  });
  const cycles = memory.filter((x) => x.stage === 'closed-cycle').slice(targets.trend.discardWarmup);
  const total = (p) => (p.some((x) => !x.available) ? null : p.reduce((s, x) => s + x.privateBytes, 0) / 1048576);
  const js = cycles.map((x) => x.heap.usedSize / 1048576),
    processes = cycles.map((x) => total(x.processes));
  const trend = (values, allowance) => {
    if (values.some((x) => x === null))
      return { available: false, reason: 'Incomplete process sample, no fabricated zero/total' };
    const first = median(values.slice(0, 3)),
      last = median(values.slice(-3)),
      delta = last - first;
    const mx = (values.length - 1) / 2,
      my = values.reduce((s, n) => s + n, 0) / values.length;
    const slope =
      values.reduce((s, y, x) => s + (x - mx) * (y - my), 0) / values.reduce((s, _, x) => s + (x - mx) ** 2, 0);
    return {
      available: true,
      minMiB: Math.min(...values),
      maxMiB: Math.max(...values),
      firstMedianMiB: first,
      lastMedianMiB: last,
      deltaMiB: delta,
      slopeMiBPerCycle: slope,
      withinProposedAllowance: delta <= allowance + first * targets.trend.relativeAllowance,
    };
  };
  const a11y = read(root, 'accessibility');
  const identities = new Map();
  for (const cycle of cycles)
    for (const process of cycle.processes) {
      if (!process.available) continue;
      const key = process.pid + ':' + process.startedAt;
      if (!identities.has(key)) identities.set(key, process);
    }
  const perProcess = [...identities.values()].map((process) => {
    const samples = cycles.map((cycle) =>
      cycle.processes.find((p) => p.pid === process.pid && p.startedAt === process.startedAt && p.available),
    );
    const role = process.commandLine.includes('--type=utility')
      ? (process.commandLine.match(/--utility-sub-type=([^ ]+)/)?.[1] ?? 'utility')
      : (process.commandLine.match(/--type=([^ ]+)/)?.[1] ??
        (process.exe.endsWith('mosaicmind.exe') ? 'native' : 'browser'));
    return {
      role,
      pid: process.pid,
      startedAt: process.startedAt,
      samples: samples.filter(Boolean).length,
      private: trend(
        samples.map((p) => (p ? p.privateBytes / 1048576 : null)),
        targets.trend.processAllowanceMiB,
      ),
      workingSet: trend(
        samples.map((p) => (p ? p.workingSet / 1048576 : null)),
        targets.trend.processAllowanceMiB,
      ),
    };
  });
  let diagnostic = null;
  try {
    diagnostic = read(root, 'post-gc-diagnostic');
  } catch {}
  return {
    manifest,
    measurements,
    natural: {
      cycles: cycles.length,
      js: trend(js, targets.trend.jsAllowanceMiB),
      allProcessPrivate: trend(processes, targets.trend.processAllowanceMiB),
      perProcess,
      workerCounts: cycles.map((x) => x.workers),
      unavailableProcesses: cycles.flatMap((x) => x.processes.filter((p) => !p.available)),
      note: 'Natural samples only. A short fixed-count observation cannot prove no leak or replace the 30-minute soak.',
    },
    diagnostic,
    a11y,
    manual: read(root, 'manual-pending'),
    nativeClose: read(root, 'suite-process'),
    startup: fs.existsSync(path.join(root, 'startup.json')) ? read(root, 'startup') : null,
    pointerVerified: read(root, 'measurements').every((r) =>
      r.samples.drag.every((s) => s.persistedDelta && (s.persistedDelta.x || s.persistedDelta.y)) &&
      r.samples.marquee.every((s) => s.selected > 0)),
  };
};
const before = summary(beforePath),
  after = summary(afterPath);
if (JSON.stringify(before.manifest) !== JSON.stringify(after.manifest)) throw Error('Fixture identity/hash mismatch');
fs.mkdirSync(outPath, { recursive: true });
fs.writeFileSync(path.join(outPath, 'comparison.json'), JSON.stringify({ before, after }, null, 2));
const compactNatural = (natural) => ({
  cycles: natural.cycles,
  js: natural.js,
  allProcessPrivate: natural.allProcessPrivate,
  processes: natural.perProcess.map((p) => ({
    role: p.role,
    samples: p.samples,
    privateFirstMiB: p.private.firstMedianMiB ?? null,
    privateLastMiB: p.private.lastMedianMiB ?? null,
    privateRangeMiB: [p.private.minMiB ?? null, p.private.maxMiB ?? null],
    workingSetFirstMiB: p.workingSet.firstMedianMiB ?? null,
    workingSetLastMiB: p.workingSet.lastMedianMiB ?? null,
  })),
  workersActiveAfterClose: natural.workerCounts.map((w) => w.active),
  unavailable: natural.unavailableProcesses.length,
  note: natural.note,
});
const compactGc = (diagnostic) =>
  diagnostic
    ? {
        kind: diagnostic.kind,
        beforeHeapMiB: diagnostic.before.heap.usedSize / 1048576,
        afterHeapMiB: diagnostic.after.heap.usedSize / 1048576,
        beforeDom: diagnostic.before.dom,
        afterDom: diagnostic.after.dom,
      }
    : null;
fs.writeFileSync(
  path.join(outPath, 'results.json'),
  JSON.stringify(
    {
      evidence: { before: beforePath, after: afterPath },
      fixtureVersion: after.manifest.fixtureVersion,
      measurementNotes: [
        'CDP insertText is not real IME; synthetic dispatch and controller wall times are separate.',
        before.pointerVerified && after.pointerVerified
          ? 'Both rounds verify pointer trajectories, persisted drag coordinates and actual marquee selection. Wall times include controller/IPC and remain separate from input-event latency.'
          : 'Baseline pointer driver lacked complete trajectory/result verification. Pointer wall times are not directly comparable.',
        'Natural memory excludes forced GC; short cycles do not establish long-term stability. Values are observations, not all budgets passed.',
      ],
      cases: after.measurements.map((a) => ({
        key: a.key,
        samples: a.samples,
        before: before.measurements.find((b) => b.key === a.key).values,
        after: a.values,
        unmetProposedBudgets: Object.entries(a.gates)
          .filter(([, pass]) => pass === false)
          .map(([key]) => key),
      })),
      natural: { before: compactNatural(before.natural), after: compactNatural(after.natural) },
      forcedGcDiagnostic: { before: compactGc(before.diagnostic), after: compactGc(after.diagnostic) },
      startupUpperBounds: { before: before.startup, after: after.startup },
      normalApplicationCloseMs: { before: before.nativeClose.closeMs, after: after.nativeClose.closeMs },
      manualPending: after.manual,
    },
    null,
    2,
  ),
);
const round = (n) => (n === null ? '—' : Math.round(n));
let md =
  '| 夹具 | 输入 p95 | 确认文字 | 新增 p95 | 首开 | 切回 | 保存 | 关闭导图 |\n|---|---:|---:|---:|---:|---:|---:|---:|\n';
for (const a of after.measurements) {
  const b = before.measurements.find((x) => x.key === a.key);
  md +=
    '| ' +
    a.key +
    ' | ' +
    ['inputP95Ms', 'confirmMs', 'addP95Ms', 'coldOpenMs', 'switchMs', 'manualSaveMs', 'closeMapMs']
      .map((k) => round(b.values[k]) + ' → ' + round(a.values[k]))
      .join(' | ') +
    ' |\n';
}
fs.writeFileSync(path.join(outPath, 'comparison.md'), md);
console.log(md);
console.log(
  JSON.stringify(
    {
      beforeNatural: before.natural,
      afterNatural: after.natural,
      remaining: after.measurements.map((x) => ({
        key: x.key,
        failed: Object.entries(x.gates)
          .filter(([, pass]) => pass === false)
          .map(([name]) => name),
      })),
      beforeClose: before.nativeClose.closeMs,
      afterClose: after.nativeClose.closeMs,
    },
    null,
    2,
  ),
);
