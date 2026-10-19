// Read-only supplemental sampling after previews settle. Never forces GC.
import fs from 'node:fs';
import path from 'node:path';
const [out,port='19713',seconds='600']=process.argv.slice(2);
const identity=JSON.parse(fs.readFileSync(path.join(out,'measure-identity.json'),'utf8').replace(/^\uFEFF/,''));
const page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page'&&t.url.includes('tauri.localhost'));
const socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j});
let sequence=0;const pending=new Map(),samples=[];
socket.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}};
const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Observer CDP timeout '+method))},10000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await call('Performance.enable');
 const actual=await evaluate(`window.__TAURI_INTERNALS__.invoke('draft_recovery_environment')`);
 if(actual.appId!==identity.appId||actual.pid!==identity.pid||actual.database!==identity.database)throw Error('Observer native identity mismatch');
 const deadline=Date.now()+Number(seconds)*1000;
 while(Date.now()<deadline){
  const state=await evaluate(`({ready:document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false',title:document.querySelector('.title-input')?.value,dialogs:[...document.querySelectorAll('dialog[open]')].map(n=>n.className),cache:[...document.querySelectorAll('[data-cache-entries]')].map(n=>({entries:+n.dataset.cacheEntries,signatureBytes:+n.dataset.cacheBytes})),workers:__t13.live,urls:{...__t13.urls}})`);
  if(state.ready){
   const row={time:new Date().toISOString(),state,pageHeap:await call('Runtime.getHeapUsage'),dom:await call('Memory.getDOMCounters'),workerHeaps:[]};
   try{
    const targets=await call('Target.getTargets');row.targetTypes=targets.targetInfos.map(t=>t.type);
    for(const t of targets.targetInfos.filter(t=>t.type==='worker')){let sessionId;try{({sessionId}=await call('Target.attachToTarget',{targetId:t.targetId,flatten:true}));row.workerHeaps.push({url:t.url,heap:await call('Runtime.getHeapUsage',{},sessionId)})}catch(e){row.workerHeaps.push({url:t.url,unavailable:String(e)})}finally{if(sessionId)await call('Target.detachFromTarget',{sessionId}).catch(()=>{})}}
   }catch(e){row.workerHeapUnavailable=String(e)}
   samples.push(row);fs.writeFileSync(path.join(out,'settled-observations.json'),JSON.stringify({identity,forcedGC:false,method:'Read-only main-page/Worker CDP Runtime.getHeapUsage where available, sampled only after current preview ready; adds debugger attachment overhead, no forced GC.',samples},null,2));
  }
  await wait(20000);
 }
}finally{socket.close()}
