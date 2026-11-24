import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

// Natural fixed-state observations finish before the explicitly labelled
// allocation/GC experiments. Worker heap capacity is separate from used heap.
export async function isolateProbe(c) {
  const { out, pid, appId, call, evaluate, open, button, click, saved, until, wait, editor, save } = c;
  const result = { appId, pid, natural: [], diagnostics: [], boundary: 'Worker and main V8 isolates are separate. Process private bytes include both isolates and native/allocator allocations; subtraction is not native retained size. No GC during natural samples.' };
  await open('T13-1MiB'); await button('分栏');
  await click('页面与阅读');
  await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value='standard';s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await click('页面与阅读');
  await evaluate(`${editor}.dispatch({selection:{anchor:0}});${editor}.scrollDOM.scrollTop=0`);
  await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`); await saved();
  const source = await evaluate(`${editor}.state.doc.toString()`);
  result.document = { utf16: source.length, utf8: Buffer.byteLength(source), codePoints: [...source].length, sha256: createHash('sha256').update(source).digest('hex'), inputChannel: 'standard' };
  const targets = (await call('Target.getTargets')).targetInfos;
  save('isolate-targets', targets);
  const workers = targets.filter(t => t.type === 'worker' && /markdownPreview/.test(t.url));
  if (workers.length !== 1) throw Error('Expected exactly one preview Worker target: ' + JSON.stringify(targets));
  result.workerTarget = workers[0];
  result.pageTarget = targets.find(t => t.type === 'page' && t.targetId === workers[0].parentId);
  result.sharedRendererPid = result.pageTarget?.pid === workers[0].pid ? workers[0].pid : null;
  if (!result.sharedRendererPid) throw Error('Worker/page renderer PID mapping unavailable');
  const { sessionId } = await call('Target.attachToTarget', { targetId: workers[0].targetId, flatten: true });
  const workerCall = (method, params = {}) => call(method, params, sessionId);
  const processTree = () => JSON.parse(execFileSync('powershell', ['-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/markdown-t13-process-memory.ps1','-RootPid',String(pid)], { encoding: 'utf8' }).replace(/^\uFEFF/, ''));
  const snapshot = async (name, method = call, worker = false) => {
    const start = c.events.length;
    await method('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
    const fd = fs.openSync(path.join(out, `${name}.heapsnapshot`), 'wx');
    for (const e of c.events.splice(start)) if (e.method === 'HeapProfiler.addHeapSnapshotChunk' && (worker ? e.sessionId === sessionId : !e.sessionId)) fs.writeSync(fd, e.params.chunk);
    fs.closeSync(fd);
  };
  const fixed = async pairs => {
    await evaluate(`${editor}.dispatch({selection:{anchor:0}});${editor}.scrollDOM.scrollTop=0;${editor}.scrollDOM.scrollLeft=0`);
    await wait(3000);
    const text = await evaluate(`${editor}.state.doc.toString()`);
    if (text !== source) throw Error('Repeated edit source changed');
    return { pairs, sha256: createHash('sha256').update(text).digest('hex'), state: await evaluate(`(()=>{const v=${editor},h=v.state.values.find(x=>x&&Array.isArray(x.done)&&Array.isArray(x.undone));return {selection:v.state.selection.toJSON(),scroll:{top:v.scrollDOM.scrollTop,left:v.scrollDOM.scrollLeft},history:h?{doneBranch:h.done.length,undoneBranch:h.undone.length}:null,dom:document.querySelectorAll('*').length,workers:__t13.live}})()`), main: await call('Runtime.getHeapUsage'), worker: await workerCall('Runtime.getHeapUsage'), processes: processTree() };
  };
  try {
    for (let cycle = 0; cycle < 9; cycle++) for (const mode of ['分栏', '即时编辑']) {
      await button(mode); await wait(3000);
      const state = await evaluate(`(()=>{const v=${editor},h=v.state.values.find(x=>x&&Array.isArray(x.done)&&Array.isArray(x.undone));return {title:document.querySelector('.title-input').value,length:v.state.doc.length,selection:v.state.selection.toJSON(),scroll:{top:v.scrollDOM.scrollTop,left:v.scrollDOM.scrollLeft},history:h?{doneBranch:h.done.length,undoneBranch:h.undone.length}:null,activeElements:document.querySelectorAll('*').length,workerCount:__t13.live,urls:{...__t13.urls}}})()`);
      const processes = processTree();
      result.natural.push({ cycle, mode, idleMs: 3000, time: new Date().toISOString(), state, main: await call('Runtime.getHeapUsage'), worker: await workerCall('Runtime.getHeapUsage'), dom: await call('Memory.getDOMCounters'), processes });
      save('isolate-progress', result);
    }
    save('isolate-natural', result);
    await button('分栏'); await wait(3000);
    result.repeatedEdits = [{ ...await fixed(0), snapshot: 'main-initial.heapsnapshot', gcDiagnostic: true }];
    await snapshot('main-initial');
    // Sampling tracks an ordinary edit/undo and the resulting complete parses.
    // This phase changes normal history and cannot be compared as fixed history.
    await workerCall('HeapProfiler.startSampling', { samplingInterval: 32768 });
    await call('HeapProfiler.startSampling', { samplingInterval: 32768 });
    await evaluate(`${editor}.dispatch({changes:{from:20,insert:'x'}})`);
    await saved(); await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
    await evaluate(`${editor}.dispatch({changes:{from:20,to:21,insert:''}})`);
    await saved(); await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
    save('worker-allocation', await workerCall('HeapProfiler.stopSampling'));
    save('main-allocation', await call('HeapProfiler.stopSampling'));
    for (const [name, method] of [['worker', workerCall], ['main', call]]) {
      const before = await method('Runtime.getHeapUsage');
      const beforeProcesses = processTree();
      await method('HeapProfiler.collectGarbage');
      const after = await method('Runtime.getHeapUsage');
      const afterProcesses = processTree();
      result.diagnostics.push({ name, forcedGC: true, before, after, beforeProcesses, afterProcesses });
      if (name === 'main') result.repeatedEdits.push({ ...await fixed(1), snapshot: 'main-diagnostic.heapsnapshot', gcDiagnostic: true });
      await snapshot(`${name}-diagnostic`, method, name === 'worker');
    }
    for (let pairs = 2; pairs <= 6; pairs++) {
      for (const changes of [{from:20,insert:'x'},{from:20,to:21,insert:''}]) {
        await evaluate(`${editor}.dispatch({changes:${JSON.stringify(changes)}})`);
        await saved(); await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
      }
      if ([3,6].includes(pairs)) {
        const name=`main-repeat-${pairs}`;
        result.repeatedEdits.push({ ...await fixed(pairs), snapshot: name+'.heapsnapshot', gcDiagnostic: true });
        await snapshot(name);
        save('isolate-progress', result);
      }
    }
    save('isolate-results', result);
  } finally { await call('Target.detachFromTarget', { sessionId }); }
}
