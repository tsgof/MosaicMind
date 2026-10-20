import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const [performanceRoot,isolateRoot,soakRoot,checksRoot,target]=process.argv.slice(2);
if(!target||fs.existsSync(target))throw Error('Fresh result required');
const read=(root,name)=>JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8').replace(/^\uFEFF/,''));
const baselineRoot='docs/audit/markdown-t14-20261019/continuation-performance-final-20261020-1';
const stats=a=>{const b=a.filter(Number.isFinite).toSorted((a,b)=>a-b);return {n:b.length,unavailable:a.length-b.length,min:b[0]??null,p50:b[Math.ceil(b.length*.5)-1]??null,p95:b[Math.ceil(b.length*.95)-1]??null,max:b.at(-1)??null};};
const comparison=path.join(performanceRoot,'comparison.json');if(fs.existsSync(comparison))throw Error('Fresh comparison required');
execFileSync('node',['scripts/summarize-markdown-live.mjs',baselineRoot,performanceRoot,comparison,soakRoot]);
const r=JSON.parse(fs.readFileSync(comparison,'utf8'));
const previous=read('docs/verification','markdown-live-input-parser-continuation-results');
r.previousLive=previous.live;
const live=read(performanceRoot,'live-results'),events=read(performanceRoot,'live-observations');
r.analysisLifecycle=live.samples.filter(s=>s.size===1048576).map(s=>{
 const lastInput=s.events.at(-1).start,traffic=s.workerTraffic;
 const posts=events.workers.filter(e=>e.kind==='post'&&traffic.some(t=>t.id===e.id&&t.noteId===e.noteId));
 return {shape:s.shape,lastInput,settled:s.derivedSettle,analyzerRequests:(events.requests??[]).filter(q=>posts.length&&q.noteId===posts[0].noteId&&q.version>=posts[0].version&&q.version<=posts.at(-1).version),requests:posts.map(p=>{
  const recv=traffic.find(e=>e.kind==='receive'&&e.id===p.id&&e.noteId===p.noteId);
  const next=events.workers.find(e=>recv&&e.kind==='receive'&&e.time>recv.time)?.time??Infinity;
  const queued=(events.requests??[]).findLast(q=>q.noteId===p.noteId&&q.version===p.version&&q.time<=p.time);
  return {id:p.id,version:p.version,enqueuedAt:queued?.time,queueState:queued?.before,enqueueToPostMs:queued?p.time-queued.time:null,postAt:p.time,receiveAt:recv?.time,postedAfterLastInputMs:p.time-lastInput,receiveAfterPostMs:recv?recv.time-p.time:null,timings:recv?.timings,wireCharacters:recv?.wireCharacters,decodeAssociation:'Temporal plus wire length before next receive; observer does not identify requests. Message transport/startup/scheduling cannot be split exactly by these clocks.',decode:(events.decodes??[]).filter(d=>recv&&d.start>=recv.time&&d.start<next&&d.characters===recv.wireCharacters),latest:p===posts.at(-1),finalCommitAfterReceiveMs:recv&&p===posts.at(-1)?s.derivedSettle.time-recv.time:null};
 })};
});
const iso=read(isolateRoot,'isolate-results');
r.isolates={evidence:isolateRoot,document:iso.document,workerTarget:iso.workerTarget,pageTarget:iso.pageTarget,sharedRendererPid:iso.sharedRendererPid,boundary:iso.boundary,natural:['分栏','即时编辑'].map(mode=>{
 const rows=iso.natural.filter(x=>x.mode===mode);
 return {mode,n:rows.length,main:Object.fromEntries(['usedSize','totalSize','embedderHeapUsedSize','backingStorageSize'].map(k=>[k,stats(rows.map(x=>x.main[k]))])),worker:Object.fromEntries(['usedSize','totalSize','embedderHeapUsedSize','backingStorageSize'].map(k=>[k,stats(rows.map(x=>x.worker[k]))])),rendererPrivateBytes:stats(rows.map(x=>x.processes.find(p=>p.pid===iso.sharedRendererPid)?.privateBytes)),treePrivateBytes:stats(rows.map(x=>x.processes.every(p=>Number.isFinite(p.privateBytes))?x.processes.reduce((n,p)=>n+p.privateBytes,0):null)),dom:rows.map(x=>x.dom),states:rows.map(x=>({cycle:x.cycle,idleMs:x.idleMs,...x.state})),unavailableProcesses:rows.flatMap(x=>x.processes.filter(p=>!Number.isFinite(p.privateBytes)))};
}),diagnostics:iso.diagnostics,repeatedEdits:iso.repeatedEdits};
const select=read(isolateRoot,'selection-results');
r.selection={evidence:isolateRoot+'/selection-results.json',clock:select.clock,fixture:select.fixture,passed:select.passed,failures:select.failures,groups:select.samples.map(s=>{const metric=(r,k)=>r.metrics.find(m=>m.name===k).value;return {channel:s.channel,mode:s.mode,dispatchToSecondRafMs:stats(s.rows.map(x=>x.secondRafMs)),sameView:s.rows.every(x=>x.sameView),sameDocument:s.rows.every(x=>x.sameDocument),layoutMs:(metric(s.after,'LayoutDuration')-metric(s.before,'LayoutDuration'))*1000,dom:s.dom};})};
r.closeFaults=read(isolateRoot,'close-fault-results');
r.engineering={evidence:checksRoot,checks:read(checksRoot,'results')};
r.desktop={evidence:'docs/audit/markdown-t14-20261019/desktop-run-results-long-tail-final-20261020-1.json',checks:read('docs/audit/markdown-t14-20261019','desktop-run-results-long-tail-final-20261020-1')};
r.evidence={
  inlineEquivalence:'docs/audit/markdown-long-tail-inline-equivalence-20261020-1/results.json',
  lezerEquivalence:'docs/audit/markdown-long-tail-lezer-20261020-1/results.json',
  inlineWork:'docs/audit/markdown-long-tail-inline-work-20261020-1.json',
  cpuProfile:'docs/audit/markdown-long-tail-profile-final-20261020-1.json',
  sourceMaps:'docs/audit/markdown-long-tail-sourcemaps-20261020-1',
  allocation:'docs/audit/markdown-long-tail-allocation-final-20261020-2.json',
  originalOwnership:'docs/audit/markdown-long-tail-old-ownership-20261020-1.json',
  sourceSnapshot:'docs/audit/markdown-long-tail-meta-20261020-1/final-source-5.json',
  queue:performanceRoot+'/queue-verification.json',
};
r.ownership=['main-initial','main-diagnostic','main-repeat-3','main-repeat-6','worker-diagnostic'].map(name=>{
 const file=path.join(isolateRoot,name+'-ownership.json'),o=JSON.parse(fs.readFileSync(file,'utf8'));
 return {evidence:file,gcDiagnostic:true,analyses:o.analyses.map(({id,astTopLevelChildren,rootPath})=>({id,astTopLevelChildren,rootPath})),historyShapes:o.history.length,boundary:o.boundary};
});
r.retainedRuns=[
 {phase:'long-tail-telemetry-before-20261020-1',status:'failed',reason:'Host mouse target offscreen after soak; normal cleanup, forced=false. Default Release restore initially failed on a new transform guard matching a comment; fixed before accepted runs.'},
 {phase:'long-tail-telemetry-20261020-2',status:'passed-intermediate',analysesAfterPairs:[2,4,4,4],boundary:'Before lifecycle fixes; includes test-only EditorView global.'},
 {phase:'long-tail-isolates-final-20261020-1',status:'passed-intermediate',analysesAfterPairs:[2,2,3,3],boundary:'Before analysisRef unmount cleanup.'},
 {phase:'long-tail-isolates-final-20261020-2',status:'passed-final-runtime',analysesAfterPairs:[2,2,3,3],boundary:'Same document within run, but preceding telemetry/soak added 15 characters; not original fixture SHA. All samples retained.'},
 {phase:'long-tail-queue-telemetry-final-20261020-1',status:'passed-collector-validation'},
 {phase:'long-tail-performance-final-20261020-1',status:'passed-intermediate-collector',boundary:'Complete 24 groups retained; no analyzer enqueue observer yet. Final result uses performance-final-2.'},
].map(x=>({evidence:'docs/audit/markdown-t14-20261019/'+x.phase,...x}));
r.collectionVerification=[performanceRoot,isolateRoot,soakRoot].map(root=>{
 const ordinary=read(root,'measurement-samples'),preclose=read(root,'measure-renderer-observations');
 return {evidence:root,ordinary:{input:ordinary.events.length,workers:ordinary.workers.length,longTasks:ordinary.longTasks.length},phases:['soak','live','diagnostics'].map(name=>{const p=read(root,name+'-observations');return {name,start:p.start,end:p.end,input:p.events.length,workers:p.workers.length,longTasks:p.longTasks.length};}),preclose:{input:preclose.inputFrames.length,workers:preclose.workers.length,longTasks:preclose.longTasks.length},errors:read(root,'summary').errors,lifecycle:['measure','restart'].map(phase=>{
  const p=read(root,phase+'-physical');
  const physical={evidence:root+'/'+phase+'-physical.json',passed:p.passed,integrity:p.integrity,migration:p.migration,counts:Object.fromEntries(['notes','histories','resources','receipts','journals'].map(k=>[k,p[k]?.length??null]))};
  return {phase,...read(root,phase+'-process'),physical,close:read(root,phase+'-close-trace')};
 })};
});
r.report='docs/verification/markdown-live-long-tail.md';r.releaseReady=false;r.originalLongSoakCloseRootCause='undetermined';
r.boundaries={memory:'Natural samples, allocation and forced-GC snapshots are separate. Strong reachable paths are not exclusive retained size; ordinary undo history is not a leak. Worker/page share renderer PID and its private bytes must not be counted twice.',close:'Original post-soak timeout remains unreplicated, root cause undetermined. No timeout/flush/destroy protection changes.',manual:'Real IME/candidate windows, system clipboard/drop, DPI, screen reader and installation remain pending. T14-G01 and original release blockers remain.'};
fs.writeFileSync(target,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({gates:r.hardGates,live:r.live.groups.length,checks:r.live.checks,soak:r.soak.elapsedMs}));
