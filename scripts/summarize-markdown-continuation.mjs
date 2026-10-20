import fs from 'node:fs';
import path from 'node:path';
const [performanceRoot, isolateRoot, soakRoot, target] = process.argv.slice(2);
if (fs.existsSync(target)) throw Error('Fresh result required');
const read = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const stats = a => { const b = a.filter(Number.isFinite).toSorted((a,b)=>a-b); return { n: b.length, unavailable:a.length-b.length, min: b[0]??null, p50: b[Math.ceil(b.length*.5)-1]??null, p95: b[Math.ceil(b.length*.95)-1]??null, max: b.at(-1)??null }; };
const result = read(performanceRoot, 'comparison');
const firstRoot='docs/audit/markdown-t14-20261019/continuation-performance-20261020-1';
const firstRaw=read(firstRoot,'raw'), firstLive=read(firstRoot,'live-results');
result.retainedPerformanceAttempt={evidence:firstRoot,runnerPassed:false,reason:'Restart process preflight comparison failed; original comparison values not recorded, specific attribute cannot be reconstructed. First normal close/physical passed. Separate recovery evidence preserves restart read/close/physical, with unavailable process exit status.',input:[...new Set(firstRaw.events.map(e=>e.title+':'+e.channel))].map(group=>({group,hostToSecondRafMs:stats(firstRaw.events.filter(e=>e.title+':'+e.channel===group&&e.data==='x'&&e.frame).map(e=>e.frame-e.start))})),preview:[...new Set(firstRaw.previews.map(e=>e.title+':'+e.channel))].map(group=>({group,afterDebounceMs:stats(firstRaw.previews.filter(e=>e.title+':'+e.channel===group).map(e=>e.afterDebounce))})),live:firstLive.samples.map(s=>({size:s.size,shape:s.shape,input:stats(s.events.map(e=>e.frame-e.start)),completeAnalysisAfterDebounceMs:s.derivedSettle.time-s.events.at(-1).start-150})),recoveryEvidence:'docs/audit/markdown-continuation-restart-recovery-20261020-1'};
result.intermediateQueuedGuard=read('docs/audit/markdown-t14-20261019/continuation-performance-20261020-2','comparison').after;
result.intermediateQueuedGuard.boundary='Only queued-result guard. The final version also applies the existing session/version guard during the debounce window. All 24 live groups and raw evidence remain at this evidence path.';
result.preRegression = read('docs/verification','markdown-live-memory-performance-results').baseline;
const live = read(performanceRoot, 'live-results'), events = read(performanceRoot, 'live-observations');
result.analysisLifecycle = live.samples.filter(s=>s.size===1048576).map(s=>{
  const lastInput=s.events.at(-1).start;
  const traffic=s.workerTraffic;
  // A parse may have been posted during the full-source fixture transaction,
  // before the per-key cursor. Join its receive with the full phase event list.
  const posts=events.workers.filter(e=>e.kind==='post'&&traffic.some(t=>t.id===e.id&&t.noteId===e.noteId));
  return { shape:s.shape,lastInput,settled:s.derivedSettle,requests:posts.map(p=>{
    const r=traffic.find(e=>e.kind==='receive'&&e.id===p.id&&e.noteId===p.noteId);
    // The observation listener runs before the application's message listener.
    // Event dispatch may exceed 10 ms for large wire payloads. Match the full
    // response interval and wire length, without inventing an exact request id
    // for the JSON.parse observer (which records no ids).
    const nextReceive=events.workers.find(e=>r&&e.kind==='receive'&&e.time>r.time)?.time??Infinity;
    return {id:p.id,version:p.version,postAt:p.time,receiveAt:r?.time,postedAfterLastInputMs:p.time-lastInput,receiveAfterPostMs:r?r.time-p.time:null,timings:r?.timings,wireCharacters:r?.wireCharacters,decodeAssociation:'Temporal and wire-character match before next observed Worker receive; JSON.parse observer has no request ids.',decode:(events.decodes??[]).filter(d=>r&&d.start>=r.time&&d.start<nextReceive&&d.characters===r.wireCharacters),latest:posts.at(-1).id===p.id,finalCommitAfterReceiveMs:r&&posts.at(-1).id===p.id?s.derivedSettle.time-r.time:null};
  })};
});
const isolate=read(isolateRoot,'isolate-results');
result.isolates={ evidence:isolateRoot,document:isolate.document,workerTarget:isolate.workerTarget,boundary:isolate.boundary,natural:['分栏','即时编辑'].map(mode=>{
  const rows=isolate.natural.filter(r=>r.mode===mode);
  return {mode,n:rows.length,main:Object.fromEntries(['usedSize','totalSize','embedderHeapUsedSize','backingStorageSize'].map(k=>[k,stats(rows.map(r=>r.main[k]))])),worker:Object.fromEntries(['usedSize','totalSize','embedderHeapUsedSize','backingStorageSize'].map(k=>[k,stats(rows.map(r=>r.worker[k]))])),treePrivateBytes:stats(rows.map(r=>r.processes.every(p=>Number.isFinite(p.privateBytes))?r.processes.reduce((n,p)=>n+p.privateBytes,0):null)),rendererPrivateBytes:stats(rows.map(r=>{const p=r.processes.filter(p=>p.role==='renderer');return p.every(p=>Number.isFinite(p.privateBytes))?p.reduce((n,p)=>n+p.privateBytes,0):null})),unavailableProcesses:rows.filter(r=>r.processes.some(p=>!Number.isFinite(p.privateBytes))).map(r=>({cycle:r.cycle,processes:r.processes})),states:rows.map(r=>({cycle:r.cycle,idleMs:r.idleMs,...r.state}))};
}),diagnostics:isolate.diagnostics};
result.evidence={ performance:performanceRoot,isolates:isolateRoot,soak:soakRoot,engineering:'docs/audit/checks-20261020-143043-92ebe8d4',lezer:'docs/audit/markdown-continuation-lezer-20261020-3',profile:'docs/audit/markdown-continuation-profile-costs-final-20261020-1.json',sourceSnapshot:'docs/audit/markdown-continuation-meta-20261020-1/source-snapshot.json',telemetry:'docs/audit/markdown-t14-20261019/continuation-telemetry-final-20261020-2',finalGuardCheck:'docs/audit/markdown-t14-20261019/continuation-final-guard-check-20261020-1',retainedFailures:['docs/audit/markdown-t14-20261019/continuation-telemetry-20261020-1','docs/audit/markdown-t14-20261019/continuation-telemetry-final-20261020-1',firstRoot,'docs/audit/markdown-continuation-restart-recovery-20261020-1'],shortDiagnostic:'docs/audit/markdown-t14-20261019/continuation-telemetry-20261020-2',intermediateIsolates:'docs/audit/markdown-t14-20261019/continuation-isolates-20261020-1'};
result.engineering={frontendFiles:44,frontendTests:613,integrationTestsIncluded:121,rustTests:71,checks:read(result.evidence.engineering,'results')};
result.lezerEquivalence=read(result.evidence.lezer,'results');
result.rendererProfile=JSON.parse(fs.readFileSync(result.evidence.profile,'utf8'));
result.allocationDiagnostics=read('docs/audit','markdown-continuation-allocation-final-20261020-1');
result.heapDiagnostics=fs.readFileSync('docs/audit/markdown-continuation-heap-final-20261020-1.json','utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(line=>{const r=JSON.parse(line);return {file:r.file,gcDiagnostic:r.gcDiagnostic,nodeCount:r.nodeCount,completeAnalysisObjects:r.completeAnalyses.length,historyShapeObjects:r.historyObjects.length,reactFibers:r.reactFibers,dataReachability:r.dataReachability,boundary:r.boundary}});
result.desktop={evidence:'docs/audit/markdown-t14-20261019/desktop-run-results-continuation-final-20261020-1.json',checks:read('docs/audit/markdown-t14-20261019','desktop-run-results-continuation-final-20261020-1')};
const selection=read(isolateRoot,'selection-results');
result.selection={evidence:isolateRoot+'/selection-results.json',clock:selection.clock,fixture:selection.fixture,passed:selection.passed,failures:selection.failures,groups:selection.samples.map(s=>{const metric=(r,k)=>r.metrics.find(m=>m.name===k).value;return {channel:s.channel,mode:s.mode,synchronousDispatchMs:stats(s.rows.map(r=>r.syncMs)),dispatchToSecondRafMs:stats(s.rows.map(r=>r.secondRafMs)),sameView:s.rows.every(r=>r.sameView),sameDocument:s.rows.every(r=>r.sameDocument),layoutMs:(metric(s.after,'LayoutDuration')-metric(s.before,'LayoutDuration'))*1000,styleMs:(metric(s.after,'RecalcStyleDuration')-metric(s.before,'RecalcStyleDuration'))*1000,dom:s.dom}})};
result.closeFaults=read(isolateRoot,'close-fault-results');
result.collectionVerification=[performanceRoot,isolateRoot,soakRoot].map(root=>{
  const ordinary=read(root,'measurement-samples'),preclose=read(root,'measure-renderer-observations');
  const phases=['soak','live','diagnostics'].map(name=>{const p=read(root,name+'-observations');return {name,start:p.start,end:p.end,input:p.events.length,workers:p.workers.length,longTasks:p.longTasks.length}});
  const counts={input:ordinary.events.length,workers:ordinary.workers.length,longTasks:ordinary.longTasks.length};
  const observed={input:preclose.inputFrames.length,workers:preclose.workers.length,longTasks:preclose.longTasks.length};
  return {evidence:root,ordinary:counts,phases,preclose:observed,countMatch:Object.keys(counts).every(k=>counts[k]+phases.reduce((n,p)=>n+p[k],0)===observed[k]),runtimeErrors:read(root,'summary').errors,lifecycle:['measure','restart'].map(phase=>{
    const p=read(root,phase+'-process'),t=read(root,phase+'-close-trace'),f=read(root,phase+'-physical');
    return {phase,appId:p.appId,normalClose:p.normalClose,exitCode:p.exitCode,disconnected:t.disconnected,stages:t.stages,physical:{passed:f.passed,integrity:f.integrity,migration:f.migration,counts:Object.fromEntries(['notes','histories','resources','receipts','journals'].map(k=>[k,f[k].length]))}};
  })};
});
result.report='docs/verification/markdown-live-input-parser-continuation.md';
result.releaseReady=false;
result.originalLongSoakCloseRootCause='undetermined';
result.boundaries={closeTimeout:'Original post-soak normal-close timeout remains unreplicated, root cause undetermined. Collector/driver changes are not a product fix.',release:'T14-G01 and existing release blockers remain.',manual:'Real Microsoft/Baidu IME, clipboard, drag/drop, DPI, screen reader and installation acceptance remain pending; synthetic events do not replace them.',memory:'Natural state and GC diagnostics separate; neither endpoint differences nor live JS/heap capacity explain exclusive native retained size or prove absence of leaks.'};
fs.writeFileSync(target,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({gates:result.hardGates,input:result.after.input,isolates:result.isolates.natural.map(r=>({mode:r.mode,main:r.main.usedSize,worker:r.worker.usedSize,workerCapacity:r.worker.totalSize,renderer:r.rendererPrivateBytes})),soak:result.soak?.elapsedMs},null,2));
