// Map actual Release CPU samples only when the independently built source-map
// bundle matches the measured minified code (apart from fixed-width hashes).
import fs from 'node:fs';
import path from 'node:path';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const [root, mapRoot, target] = process.argv.slice(2);
if (fs.existsSync(target)) throw Error('Fresh profile summary required');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const normalize = code => code.replace(/\n?\/\/# sourceMappingURL=[^\n]+/g, '').replace(/-[A-Za-z0-9_-]{8}\.js/g, '-00000000.js').trim();
const maps = [], checked = [];
for (const file of fs.readdirSync(path.join(mapRoot, 'assets')).filter(f => f.endsWith('.js.map'))) {
  const source = path.join(mapRoot, 'assets', file.slice(0, -4)), normalized = normalize(fs.readFileSync(source, 'utf8'));
  const match = fs.readdirSync('dist/assets').filter(f => f.endsWith('.js')).find(f => normalize(fs.readFileSync(path.join('dist/assets', f), 'utf8')) === normalized);
  checked.push({ map: file, matchedProductionBundle: match ?? null });
  if (match) maps.push({ match, map: new TraceMap(read(path.join(mapRoot, 'assets', file))) });
}
const owner = source => {
  if (!source) return null;
  for (const [name, pattern] of [
    ['original-source construction/history', /sourceChanges\.ts|sourceHistory\.ts/],
    ['textarea bridge', /nativeMarkdownInput\.ts/],
    ['fixed save/checkpoint snapshot', /documentSession\.ts|saveCoordinator\.ts|draftRecovery\.ts|prepareNote\.ts|noteContent\.ts/],
    ['workspace subscriptions', /workspace\.ts|zustand/],
    ['Lezer Markdown', /@lezer\/markdown/], ['CodeMirror view/layout JS', /@codemirror\/view/],
    ['CodeMirror state', /@codemirror\/state/], ['CodeMirror language', /@codemirror\/language|lang-markdown/],
    ['React commit/render/scheduler', /react-dom|react\/|scheduler/],
    ['preview React tree/cache', /MarkdownPreview\.tsx/], ['local projection', /markdownLive\.ts/],
    ['Worker JSON decode/queue', /markdownPreviewClient\.ts|markdownTransport\.ts/],
    ['editor component', /MarkdownSourceEditor\.tsx/],
  ]) if (pattern.test(source)) return name;
  return source.includes('node_modules') ? 'other dependency' : 'other application JS';
};
const profiles = [];
for (const file of fs.readdirSync(root).filter(f => /-cpu\.json$/.test(f))) {
  const p = read(path.join(root, file)), nodes = new Map(p.nodes.map(n => [n.id, n])), parents = new Map(), positions = new Map();
  for (const n of p.nodes) {
    for (const child of n.children ?? []) parents.set(child, n.id);
    const mapping = maps.find(m => n.callFrame.url.endsWith('/' + m.match));
    if (mapping && n.callFrame.lineNumber >= 0) positions.set(n.id, originalPositionFor(mapping.map, { line: n.callFrame.lineNumber + 1, column: n.callFrame.columnNumber }));
  }
  const costs = {}, functions = {};
  for (let i = 0; i < p.samples.length; i++) {
    const leaf = p.samples[i], duration = p.timeDeltas?.[i] ?? (p.endTime - p.startTime) / p.samples.length;
    let category = nodes.get(leaf).callFrame.functionName, id = leaf, location;
    if (!['(garbage collector)', '(idle)', '(program)'].includes(category)) {
      while (id && !location) { const candidate = positions.get(id); if (candidate?.source) location = candidate; else id = parents.get(id); }
      category = location ? owner(location.source) : 'unmapped/native JS';
    }
    costs[category] = (costs[category] ?? 0) + duration;
    if (location) { const name = `${location.source}:${location.line}:${nodes.get(leaf).callFrame.functionName}`; functions[name] = (functions[name] ?? 0) + duration; }
  }
  profiles.push({ file, sampledUsByOwner: costs, topFunctionsUs: Object.entries(functions).sort((a, b) => b[1] - a[1]).slice(0, 24), samples: p.samples.length });
}
const timelines = [];
for (const file of fs.readdirSync(root).filter(f => /-timeline\.json$/.test(f))) {
  const trace = read(path.join(root, file)), totals = {};
  for (const e of trace.traceEvents) if (e.ph === 'X' && ['Layout', 'UpdateLayoutTree', 'PrePaint', 'Paint', 'FunctionCall'].includes(e.name)) {
    const row = totals[e.name] ??= { n: 0, totalMs: 0, maxMs: 0 }; row.n++; row.totalMs += (e.dur ?? 0) / 1000; row.maxMs = Math.max(row.maxMs, (e.dur ?? 0) / 1000);
  }
  timelines.push({ file, totals, boundary: 'Trace categories overlap; do not sum them as exclusive wall time. Profiling may perturb these diagnostic input groups.' });
}
const raw = read(path.join(root, 'raw.json'));
const roundCosts = (raw.roundCosts ?? []).map(r => { const start = Object.fromEntries(r.start.metrics.map(m => [m.name, m.value])), end = Object.fromEntries(r.end.metrics.map(m => [m.name, m.value])); return { title: r.title, channel: r.channel, round: r.round, durationMs: Object.fromEntries(['LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration'].map(k => [k, (end[k] - start[k]) * 1000])), boundary: r.boundary }; });
fs.writeFileSync(target, JSON.stringify({ checked, profiles, timelines, roundCosts, boundary: 'CPU uses exclusive leaf samples attributed to nearest mapped caller, includes pacing/GC/idle; sample costs are diagnostic, not a per-keystroke latency. Layout/style counters span input, pacing, preview and saves. Complete parse/JSON/message timings remain separately in raw Worker records.' }, null, 2));
