// Fixed-state natural observations precede all GC/snapshot experiments.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { closeFaultProbe } from './markdown-close-fault-probe.mjs';

export async function attributionProbe(c) {
  const { out, appId, pid, call, evaluate, until, invoke, editor, open, click, button, saved, save, wait } = c;
  const identity = await invoke('draft_recovery_environment');
  if (identity.appId !== appId || identity.pid !== pid || path.resolve(identity.database).toLowerCase() !== path.resolve(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase()) throw Error('Attribution identity mismatch');
  const result = { appId, pid, startedAt: new Date().toISOString(), natural: [], consumers: [], diagnostic: [], failures: [], forcedGCInNatural: false };
  const frames = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const settle = async () => { await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`); await saved(); await frames(); await wait(3000); };
  const processTree = () => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `$all=Get-CimInstance Win32_Process;$ids=@(${pid});do{$more=@($all|Where-Object {$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids}|ForEach-Object {$_.ProcessId});$ids+=$more}while($more.Count);@($all|Where-Object {$_.ProcessId -in $ids}|ForEach-Object {$p=Get-Process -Id $_.ProcessId -ErrorAction Stop;@{pid=$p.Id;parent=$_.ParentProcessId;path=$_.ExecutablePath;command=$_.CommandLine;startedAt=$p.StartTime.ToString('o');privateBytes=$p.PrivateMemorySize64;workingSet=$p.WorkingSet64}})|ConvertTo-Json -Depth 4`], { encoding: 'utf8' }));
  const sample = async (cycle, mode) => {
    const metrics = await call('Performance.getMetrics');
    const state = await evaluate(`(()=>{const v=${editor};const h=v.state.values.find(x=>x&&Array.isArray(x.done)&&Array.isArray(x.undone));return {title:document.querySelector('.title-input').value,utf16:v.state.doc.length,selection:v.state.selection.toJSON(),history:h?{done:h.done.length,undone:h.undone.length}:null,mode:${JSON.stringify(mode)},activeElements:document.querySelectorAll('*').length,editorElements:v.dom.querySelectorAll('*').length,workers:__t13.live,urls:{...__t13.urls},cache:[...document.querySelectorAll('[data-cache-entries]')].map(n=>({entries:+n.dataset.cacheEntries,bytes:+n.dataset.cacheBytes})),checkpoint:document.querySelector('[data-checkpoint-status]')?.dataset.checkpointStatus}})()`);
    result.natural.push({ cycle, mode, time: new Date().toISOString(), metrics, dom: await call('Memory.getDOMCounters'), state, processTree: processTree() }); save('attribution-progress', result);
  };
  try {
    await open('T13-1MiB'); await click('页面与阅读');
    await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value='standard';s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await click('页面与阅读');
    await button('分栏'); await evaluate(`${editor}.dispatch({selection:{anchor:0}});${editor}.scrollDOM.scrollTop=0`); await settle();
    for (let cycle = 0; cycle < 9; cycle++) {
      if (cycle) {
        for (const mode of ['即时编辑', '源码', '阅读预览', '分栏']) { await button(mode); await frames(); }
        result.consumers.push(await evaluate(`new Promise((resolve,reject)=>{const w=new Worker(__t13.workerUrl,{type:'module'}),start=performance.now();w.onmessage=e=>{try{if(e.data.error)throw Error(e.data.error);const a=JSON.parse(e.data.analysisJson);resolve({elapsedMs:performance.now()-start,wireCharacters:e.data.analysisJson.length,astChildren:a.ast.children.length,targets:a.exportTargets.targets.length})}catch(e){reject(e)}finally{w.terminate()}};w.onerror=e=>{w.terminate();reject(Error(e.message))};w.postMessage({requestId:1,noteId:'fixed-consumer',localVersion:0,source:${editor}.state.doc.toString(),purpose:'references'})})`));
      }
      await settle(); await sample(cycle, 'split');
      await button('即时编辑'); await settle(); await sample(cycle, 'live');
      await button('分栏'); await settle();
    }
    save('attribution-natural', result);
    result.ownership = await evaluate(`(()=>{let f=document.querySelector('.markdown-preview');f=f[Object.keys(f).find(k=>k.startsWith('__reactFiber'))];let a;while(f&&!a){for(let h=f.memoizedState;h;h=h.next){if(h.memoizedState?.analysis?.ast){a=h.memoizedState.analysis;break}}f=f.return}if(!a)throw Error('analysis unavailable');const count=n=>1+('children'in n?n.children.reduce((s,c)=>s+count(c),0):0);return {astNodes:count(a.ast),hastNodes:count(a.tree),astJsonCharacters:JSON.stringify(a.ast).length,hastJsonCharacters:JSON.stringify(a.tree).length,signatureCharacters:a.previewKeys.reduce((s,k)=>s+k.length,0),signed:a.previewKeys.filter(Boolean).length,signatures:a.previewKeys.length,derivedJsonCharacters:JSON.stringify(a.derived).length,targets:a.exportTargets.targets.length,timings:a.timings}})()`);
    // Snapshots imply GC and are outside the natural series. CDP chunks are
    // temporarily buffered by the driver, then written without joining them.
    const snapshot = async label => {
      const filename = path.join(out, `diagnostic-${label}.heapsnapshot`), fd = fs.openSync(filename, 'wx');
      const start = c.events.length;
      await call('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: true });
      for (const e of c.events.splice(start)) if (e.method === 'HeapProfiler.addHeapSnapshotChunk') fs.writeSync(fd, e.params.chunk);
      fs.closeSync(fd);
      result.diagnostic.push({ kind: label, implicitGC: true, metrics: await call('Performance.getMetrics'), file: path.basename(filename) }); save('attribution-progress', result);
      result.diagnostic.at(-1).history = await evaluate(`(()=>{const h=${editor}.state.values.find(x=>x&&Array.isArray(x.done)&&Array.isArray(x.undone));return h?{doneBranch:h.done.length,undoneBranch:h.undone.length}:null})()`);
    };
    await call('HeapProfiler.enable');
    for (const label of ['retained-before', 'retained-after']) {
      if (label === 'retained-after') for (let n = 0; n < 5; n++) { await button('即时编辑'); await frames(); await button('分栏'); await settle(); }
      await snapshot(label);
    }
    await call('HeapProfiler.disable');
    // Keep response failures/retries separate from the fixed-history series.
    result.retries = [];
    for (let n = 0; n < 4; n++) {
      await open('T13-small');
      await evaluate(`(()=>{const original=Worker.prototype.postMessage;let once=true;Worker.prototype.postMessage=function(data,...rest){if(once&&data.purpose!=='references'){once=false;queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{requestId:data.requestId,error:'isolated response failure'}})));return}return original.call(this,data,...rest)};window.__restoreAttributionPost=()=>Worker.prototype.postMessage=original})()`);
      await open('T13-1MiB');
      await until(`!![...document.querySelectorAll('button')].find(b=>b.textContent==='重试预览')`);
      await evaluate('__restoreAttributionPost();delete window.__restoreAttributionPost');
      await button('重试预览'); await settle();
      result.retries.push(await evaluate(`({workers:__t13.live,urls:{...__t13.urls},alerts:[...document.querySelectorAll('[role="alert"]')].map(n=>n.textContent)})`));
      result.retries.at(-1).metrics = await call('Performance.getMetrics');
      result.retries.at(-1).dom = await call('Memory.getDOMCounters');
    }
    await call('HeapProfiler.enable');
    await snapshot('retained-after-retries');
    await call('HeapProfiler.disable');
    await closeFaultProbe(c);
    result.finishedAt = new Date().toISOString(); save('attribution-results', result);
  } catch (error) { result.failures.push(String(error.stack)); save('attribution-failed', result); throw error; }
}
