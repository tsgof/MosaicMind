import { workbenchProbe } from './workbench-desktop.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fixtures } from './markdown-t13-fixtures.mjs';
import { continuousUse } from './markdown-t14-soak.mjs';
import { lifecycleProbe } from './markdown-t13-lifecycle.mjs';
import { liveProbe } from './markdown-live-probe.mjs';
import { closeFaultProbe } from './markdown-close-fault-probe.mjs';
import { attributionProbe } from './markdown-attribution-probe.mjs';
import { selectionProbe } from './markdown-selection-probe.mjs';
import { isolateProbe } from './markdown-isolate-probe.mjs';
const [out, appId, phase, port, pidText, minutesText, quickText, reuseSeeds] = process.argv.slice(2).filter(value => !['--live','--attribution','--close-faults','--selection','--telemetry-check','--isolate','--workbench'].includes(value));
const telemetryCheck=process.argv.includes('--telemetry-check');
const pid=Number(pidText), minutes=Number(minutesText);
if(!/^com\.mosaicmind\.releasesmoke\.(markdown20261019\.t13\.run|markdown20261018\.t12\.source)\d{14}$/.test(appId)||!pid)throw Error('T13 identity required');
const wait=ms=>new Promise(r=>setTimeout(r,ms)), save=(name,value)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value,null,2));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
let page;for(let i=0;i<200;i++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/^https?:\/\/tauri\.localhost\//.test(p.url));}catch{}if(page)break;await wait(100);}
if(!page)throw Error('WebView unavailable');
const socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j});
let seq=0;const pending=new Map(),events=[],errors=[];
socket.onmessage=e=>{const m=JSON.parse(e.data);const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}else events.push(m);if(m.method==='Runtime.exceptionThrown')errors.push(m.params)};
const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},90000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result?.value};
const until=async expr=>{const started=Date.now(),limit=expr.includes('.markdown-preview')?360000:90000;while(Date.now()-started<limit){if(await evaluate(expr))return;await wait(25)}throw Error('Timed out '+expr)};
const invoke=(name,args={})=>evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const sql=(query,values=[],write=false)=>invoke('plugin:sql|'+(write?'execute':'select'),{db:'sqlite:mosaicmind.db',query,values});
const editor='document.querySelector(".cm-content").cmTile.root.view';
const click=label=>evaluate(`document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`);
const button=label=>evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)}&&!b.disabled).click()`);
const key=async(k,code,vk,modifiers=0)=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:k,code,windowsVirtualKeyCode:vk,modifiers,...(type==='keyDown'&&!modifiers&&k.length===1?{text:k,unmodifiedText:k}:{})})};
const saved=()=>until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
// Test-only observation of the existing analyzer ref. Store metadata only,
// so enqueue time is distinct from Worker post and no analysis/source is held.
const observeAnalyzer=()=>evaluate(`(()=>{if(!globalThis.__t13)return;const section=document.querySelector('.markdown-preview');if(!section)return;let f=section[Object.keys(section).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){const a=h.memoizedState?.current;if(!a||typeof a.analyze!=='function'||typeof a.diagnostics!=='function'||a.__t13Observed)continue;const analyze=a.analyze;a.__t13Observed=true;a.analyze=function(request,...args){const entry={time:performance.now(),noteId:request.noteId,version:request.localVersion,length:request.source.length,before:a.diagnostics()};(__t13.requests??=[]).push(entry);const promise=analyze.call(this,request,...args);promise.then(()=>{entry.end=performance.now();entry.outcome='resolved'},error=>{entry.end=performance.now();entry.outcome=error?.name==='AbortError'?'superseded':'rejected'});return promise};return}})()`);
const open=async title=>{await until(`[...document.querySelectorAll('.note-list-item')].some(b=>b.getAttribute('aria-label')===${JSON.stringify(title)})`);const t=performance.now();await evaluate(`[...document.querySelectorAll('.note-list-item')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(title)}).click()`);await until(`document.querySelector('.title-input')?.value===${JSON.stringify(title)}&&!!document.querySelector('.cm-editor, .prose-editor')&&!document.querySelector('.cm-editor')?.classList.contains('cm-readonly')`);await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);const ms=performance.now()-t;await observeAnalyzer();return ms};
const stats=a=>{const b=a.toSorted((a,b)=>a-b);return {n:b.length,p50:b[Math.ceil(.5*b.length)-1]??null,p95:b[Math.ceil(.95*b.length)-1]??null,max:b.at(-1)??null}};
let expected=fs.existsSync(path.join(out,'expected.json'))?JSON.parse(fs.readFileSync(path.join(out,'expected.json'),'utf8')):[];
const raw={phase,appId,startedAt:new Date().toISOString(),input:[],opens:[],previews:[],roundPreviews:[],memory:[],workers:[],failures:[]};
try{
 await call('Runtime.enable');await call('Performance.enable');await until(`!!document.querySelector('.app-shell')`);
 const env=await invoke('draft_recovery_environment'),root=path.join(process.env.APPDATA,appId);
 if(env.appId!==appId||env.pid!==pid||path.resolve(env.database).toLowerCase()!==path.join(root,'mosaicmind.db').toLowerCase()||path.resolve(env.journalDirectory).toLowerCase()!==path.join(root,'drafts-v1').toLowerCase()||path.resolve(env.resourceDirectory).toLowerCase()!==path.join(root,'assets').toLowerCase()||await invoke('plugin:app|identifier')!==appId)throw Error('Native identity mismatch');
 if(!(await sql('PRAGMA database_list')).some(r=>path.resolve(r.file).toLowerCase()===path.resolve(env.database).toLowerCase()))throw Error('SQL identity mismatch');
 save(phase+'-identity',{...env,verified:true});
 await evaluate(`(()=>{window.__closeProbe={events:[],native:[],nativeBoundary:'fetch transport only; invoke is non-writable in Tauri 2.12'};return window.__TAURI_INTERNALS__.invoke('plugin:event|listen',{event:'tauri://close-requested',target:{kind:'Window',label:'main'},handler:window.__TAURI_INTERNALS__.transformCallback(event=>__closeProbe.events.push({time:performance.now(),event}))})})()`);
 save('browser-environment',await evaluate(`({userAgent:navigator.userAgent,width:innerWidth,height:innerHeight,dpr:devicePixelRatio,visibility:document.visibilityState,hardwareConcurrency:navigator.hardwareConcurrency,memory:navigator.deviceMemory})`));
 if(phase==='restart'){
   await button('全部文档');for(const item of expected){const row=(await sql('SELECT * FROM notes WHERE id=?',[item.id]))[0];if(row.content_json!==item.raw)throw Error('Restart source mismatch '+item.title);await open(item.title);if(item.source!==undefined){if(await evaluate(`${editor}.state.doc.toString()`)!==item.source.replace(/\r\n?/g,'\n'))throw Error('Editor restart mismatch');}}
   save('restart-results',{passed:true,notes:expected.length,integrity:await sql('PRAGMA integrity_check'),errors});
 }else{
   if(reuseSeeds){
     expected=JSON.parse(fs.readFileSync(reuseSeeds,'utf8'));await button('全部文档');
     if((await sql('SELECT id FROM notes')).length!==expected.length)throw Error('Replay fixture count mismatch');
     for(const item of expected){if((await sql('SELECT title FROM notes WHERE id=?',[item.id]))[0]?.title!==item.title)throw Error('Replay fixture identity mismatch');await open(item.title);
       if(item.source!==undefined)await evaluate(`${editor}.dispatch({changes:{from:0,to:${editor}.state.doc.length,insert:${JSON.stringify(item.source)}},selection:{anchor:0}})`);
       else{await evaluate(`document.querySelector('.prose-editor').focus()`);await key('a','KeyA',65,2);await call('Input.insertText',{text:item.rich.content[0].content[0].text});}
       await saved();
     }
     save('replay-setup',{method:'Known isolated fixture IDs only; CodeMirror full-source fixture transaction / TipTap selection replacement before measurement, then ordinary autosave. Not an input-latency sample.',source:reuseSeeds});save('fixtures',expected);
   }else{
     if((await sql('SELECT id FROM notes')).length)throw Error('Fresh empty DB required');
     expected=fixtures();save('fixtures',expected);
     for(const item of expected){const content=item.rich??{format:'markdown',schemaVersion:1,source:item.source,textFormat:{encoding:'utf-8',bom:false,eol:'lf'}};await sql('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES(?,?,?,?,?,?)',[item.id,item.title,JSON.stringify(content),item.source??'旧富文本',new Date().toISOString(),new Date().toISOString()],true)}
     await button('全部文档');
   }
   // Instrument this isolated renderer only. No production debug API or persistence changes.
   await evaluate(`(()=>{window.__t13={samples:[],workers:[],live:0,urls:{created:0,revoked:0}};const W=window.Worker;window.Worker=class extends W{constructor(...args){super(...args);window.__t13.workerUrl=String(args[0]);window.__t13.live++;this.addEventListener('message',e=>window.__t13.workers.push({kind:'receive',time:performance.now(),id:e.data.requestId,noteId:e.data.noteId,version:e.data.localVersion,timings:e.data.timings,wireCharacters:e.data.analysisJson?.length}));}postMessage(data,...rest){window.__t13.workers.push({kind:'post',time:performance.now(),id:data.requestId,noteId:data.noteId,version:data.localVersion,length:data.source?.length});return super.postMessage(data,...rest)}terminate(){window.__t13.live--;return super.terminate()}};for(const k of ['createObjectURL','revokeObjectURL']){const fn=URL[k];URL[k]=function(...args){window.__t13.urls[k==='createObjectURL'?'created':'revoked']++;return fn.apply(this,args)}};document.addEventListener('beforeinput',e=>{if(!e.target.closest('.cm-editor,.prose-editor'))return;const v=document.querySelector('.cm-content')?.cmTile?.root.view;const before=v?.state.doc.length;const sample={start:performance.now(),data:e.data,type:e.inputType,title:document.querySelector('.title-input')?.value,channel:document.querySelector('.source-label')?.textContent.includes('兼容')?'compatible':v?'standard':'tiptap'};window.__t13.samples.push(sample);requestAnimationFrame(()=>{sample.raf=performance.now();sample.visible=v?v.state.doc.length===before+(e.data?.length??0)&&v.state.sliceDoc(v.state.selection.main.head-(e.data?.length??0),v.state.selection.main.head)===e.data:e.target.textContent.includes(e.data??'');requestAnimationFrame(()=>sample.frame=performance.now())})},true);new PerformanceObserver(list=>{(window.__t13.longTasks??=[]).push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration}))) }).observe({type:'longtask',buffered:true})})()`);
   // The frozen invoke property cannot be replaced. Observe only selected
   // custom-protocol fetch requests without recording request bodies or keys.
   await evaluate(`(()=>{const original=window.fetch;__t13.native=[];__t13.nativeBoundary='fetch response headers; excludes postMessage fallback and response decoding';window.fetch=async function(url,...args){let name='';try{const u=new URL(String(url));if(u.hostname==='ipc.localhost')name=decodeURIComponent(u.pathname.slice(1))}catch{}const tracked=/draft_checkpoint|history|save_document|read_document_resource/.test(name),start=performance.now(),entry=name&&__closeProbe.events.length?{name,start}:null;if(entry&&__closeProbe.native.length<100)__closeProbe.native.push(entry);try{const response=await original.call(this,url,...args);if(entry)entry.end=performance.now();return response}catch(error){if(entry)entry.error=String(error);throw error}finally{if(tracked)__t13.native.push({name,start,end:performance.now(),boundary:__t13.nativeBoundary})}};if(window.fetch===original)throw Error('Native transport observer unavailable')})()`);
   await evaluate(`(()=>{const parse=JSON.parse;__t13.decodes=[];JSON.parse=function(...args){const start=performance.now(),value=parse.apply(this,args);if(value?.ast&&value?.tree)__t13.decodes.push({start,end:performance.now(),characters:args[0].length});return value}})()`);
   // Supplement the common state/frame boundary with actual displayed DOM text
   // and geometry checks. This adds no product API and never replaces an edit.
   await evaluate(`document.addEventListener('beforeinput',e=>{if(!e.data||!e.target.closest('.cm-editor,.prose-editor'))return;const sample=__t13.samples.at(-1);requestAnimationFrame(()=>{const v=document.querySelector('.cm-content')?.cmTile?.root.view,n=v?.dom.querySelector('.markdown-native-input');if(n){const head=v.state.selection.main.head,r=n.getBoundingClientRect();sample.domVerified=n.value.slice(head-(+(n.dataset.sourceFrom??0))-e.data.length,head-(+(n.dataset.sourceFrom??0)))===e.data&&n.selectionEnd===head-(+(n.dataset.sourceFrom??0))&&r.width>0&&r.height>0;}else if(v){try{const head=v.state.selection.main.head,a=v.domAtPos(head-e.data.length),b=v.domAtPos(head),r=document.createRange();r.setStart(a.node,a.offset);r.setEnd(b.node,b.offset);const rect=r.getBoundingClientRect(),pane=v.scrollDOM.getBoundingClientRect();sample.domVerified=r.toString()===e.data&&rect.bottom>=pane.top&&rect.top<=pane.bottom;}catch{sample.domVerified=false}}else sample.domVerified=e.target.textContent.includes(e.data);});},true)`);
   await evaluate(`(()=>{__t13.previewSettled=[];new MutationObserver(records=>{for(const r of records){if(r.type==='attributes'&&r.attributeName==='aria-busy'&&r.target.matches('.markdown-preview')&&r.target.getAttribute('aria-busy')==='false'){const value={title:document.querySelector('.title-input')?.value,inputIndex:__t13.samples.length-1,time:performance.now()};__t13.previewSettled.push(value);requestAnimationFrame(()=>requestAnimationFrame(()=>value.frame=performance.now()));}}}).observe(document.querySelector('.app-shell'),{attributes:true,subtree:true,attributeFilter:['aria-busy']});})()`);
   for(const title of telemetryCheck?['T13-1MiB']:quickText==='True'?[]:['T13-small','T13-100k','T13-1MiB','T13-legacy']){
     raw.opens.push({title,kind:reuseSeeds?'replay-warm-first':'first-open',ms:await open(title)});
     if(title!=='T13-legacy')await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
     for(const channel of title==='T13-legacy'?['tiptap']:['auto','standard']){
       if(channel!=='tiptap'){await click('编辑外观');await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value=${JSON.stringify(channel)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await click('编辑外观');await wait(150)}
       for(let round=0;round<(telemetryCheck?1:3);round++){
         const roundStartMetrics=await call('Performance.getMetrics');
         await evaluate(title==='T13-legacy'?`(()=>{const e=document.querySelector('.prose-editor');e.focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`:`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`);
         if(round===0&&channel==='auto'&&title!=='T13-small'){await call('Profiler.enable');await call('Profiler.start')}
         for(let i=0;i<(telemetryCheck?6:100);i++){const start=performance.now();await key('x','KeyX',88);await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);raw.input.push({title,channel,round,index:i,cdpToFrame:performance.now()-start});await wait(12)}
         if(round===0&&channel==='auto'&&title!=='T13-small'){save(title+'-cpu',(await call('Profiler.stop')).profile);await call('Profiler.disable')}
         await saved();if(title!=='T13-legacy')await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
         (raw.roundCosts??=[]).push({title,channel,round,start:roundStartMetrics,end:await call('Performance.getMetrics'),boundary:'Includes input, pacing, preview and save; CPU profile apportions JS self time; these counters apportion renderer layout/style/script, not photon latency.'});
         if(title!=='T13-legacy'){
           const result=await evaluate(`(()=>{const index=__t13.samples.length-1,sample=__t13.samples[index],settled=__t13.previewSettled.findLast(s=>s.title===${JSON.stringify(title)}&&s.inputIndex===index);return {sample,settled}})()`);
           if(!result.settled?.frame)await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
           const settled=await evaluate(`__t13.previewSettled.findLast(s=>s.title===${JSON.stringify(title)}&&s.inputIndex===__t13.samples.length-1)`);
           if(!settled?.frame)throw Error('Missing final-key preview frame sample');
           raw.roundPreviews.push({title,channel,round,start:result.sample.start,end:settled.frame,total:settled.frame-result.sample.start,debounce:150,afterDebounce:settled.frame-result.sample.start-150});
         }
         raw.memory.push({title,channel,round,metrics:await call('Performance.getMetrics'),dom:await call('Memory.getDOMCounters'),diagnostics:await evaluate(`({live:__t13.live,urls:__t13.urls,performance:globalThis.__mosaicPerformance?.()})`)});
         save('raw-in-progress',raw);
       }
       if(title!=='T13-legacy')for(let n=0;n<(telemetryCheck?1:10);n++){
         const t=await evaluate(`performance.now()`),index=await evaluate(`__t13.workers.length`);await key('p','KeyP',80);await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);const end=await evaluate(`performance.now()`),worker=await evaluate(`__t13.workers.slice(${index})`);raw.previews.push({title,channel,index:n,start:t,end,total:end-t,debounce:150,afterDebounce:end-t-150,worker});
       }
     }
     await saved();
   }
   for(let round=0;round<(quickText==='True'?0:5);round++)for(const title of ['T13-small','T13-100k','T13-1MiB'])raw.opens.push({title,kind:'reopen',round,ms:await open(title)});
   raw.workers=await evaluate(`__t13.workers`);raw.events=await evaluate(`__t13.samples`);raw.longTasks=await evaluate(`__t13.longTasks`);raw.decodes=await evaluate(`__t13.decodes`);raw.native=await evaluate(`__t13.native`);
   if(raw.events.filter(r=>r.frame&&r.visible).length<raw.input.length)throw Error('Insufficient actual beforeinput/display samples');
   if(raw.events.filter(r=>r.data==='x'&&r.domVerified).length!==raw.input.length)throw Error('DOM character/geometry validation failed');
   if(!telemetryCheck&&quickText!=='True'&&!reuseSeeds){
     const exact=[];
     for(const item of expected){const row=(await sql('SELECT * FROM notes WHERE id=?',[item.id]))[0],body=JSON.parse(row.content_json);const wanted=item.rich?item.rich.content[0].content[0].text+'x'.repeat(300):item.source+'x'.repeat(300)+'p'.repeat(10)+'x'.repeat(300)+'p'.repeat(10);const actual=item.rich?row.plain_text:body.source;if(actual!==wanted||row.plain_text!==wanted)throw Error('Full source/index mismatch after all individual keys: '+item.title);exact.push({id:item.id,title:item.title,bytes:Buffer.byteLength(actual),sha256:hash(actual),passed:true});}
     save('measurement-exact-source',exact);
   }
   raw.telemetryCheck=telemetryCheck;
   // Capture the arrays and boundary in one renderer task. A separate cursor
   // read could skip a Worker response delivered between the two CDP calls.
   const ordinaryEnd=await evaluate('({events:__t13.samples,workers:__t13.workers,requests:__t13.requests??[],longTasks:__t13.longTasks??[],native:__t13.native,decodes:__t13.decodes,time:performance.now()})');
   for(const field of ['events','workers','requests','longTasks','native','decodes'])raw[field]=ordinaryEnd[field];
   save('measurement-samples',raw);
   let cursor={samples:ordinaryEnd.events.length,workers:ordinaryEnd.workers.length,requests:ordinaryEnd.requests.length,longTasks:ordinaryEnd.longTasks.length,native:ordinaryEnd.native.length,time:ordinaryEnd.time};
   const segment=async name=>{const observation=await evaluate(`({start:${cursor.time},end:performance.now(),events:__t13.samples.slice(${cursor.samples}),workers:__t13.workers.slice(${cursor.workers}),requests:(__t13.requests??[]).slice(${cursor.requests}),longTasks:(__t13.longTasks??[]).slice(${cursor.longTasks}),native:__t13.native.slice(${cursor.native}),decodes:__t13.decodes.filter(e=>e.start>=${cursor.time}),previewSettled:__t13.previewSettled.filter(e=>e.time>=${cursor.time})})`);save(name+'-observations',observation);cursor={samples:cursor.samples+observation.events.length,workers:cursor.workers+observation.workers.length,requests:cursor.requests+observation.requests.length,longTasks:cursor.longTasks+observation.longTasks.length,native:cursor.native+observation.native.length,time:observation.end};};
   if(process.argv.includes('--workbench'))await workbenchProbe({out,appId,pid,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait});
   if(minutes>0)raw.soak=await continuousUse({out,appId,pid,minutes,raw,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait});
   await segment('soak');
   if(process.argv.includes('--live'))await liveProbe({out,appId,pid,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait,events});
   await segment('live');
   if(process.argv.includes('--close-faults'))await closeFaultProbe({out,appId,pid,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait,events});
   if(process.argv.includes('--attribution'))await attributionProbe({out,appId,pid,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait,events});
   if(process.argv.includes('--selection'))await selectionProbe({out,appId,pid,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait,events});
   if(process.argv.includes('--isolate'))await isolateProbe({out,appId,pid,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait,events});
   if(reuseSeeds&&path.basename(out).startsWith('after-replay'))await lifecycleProbe({out,appId,open,editor,evaluate,call,key,until,saved,save,wait});
   for(const item of expected){const row=(await sql('SELECT * FROM notes WHERE id=?',[item.id]))[0];item.raw=row.content_json;item.source=JSON.parse(row.content_json).source;item.sha256=hash(item.raw)}save('expected',expected);
   save('paint-check',{screenshot: 'final.png',method:'State/character and DOM text/geometry checked in first rAF; second rAF is an upper frame boundary, not hardware photon timing',input:'CDP keyDown/up, individual ASCII keys; not real IME',domChecks:raw.events.filter(e=>e.data==='x').map(e=>e.domVerified)});fs.writeFileSync(path.join(out,'final.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
   await segment('diagnostics');
   const observations=await evaluate(`({boundary:'Read-only renderer observations before HWND close request; raw/measurement-samples contain ordinary benchmark only. Close stages are in separate close-watch files.',events:__t13.samples,workers:__t13.workers,longTasks:__t13.longTasks,native:__t13.native,previewSettled:__t13.previewSettled,recordedAt:performance.now()})`);
   save(phase+'-driver-observations',observations);
   save('raw',raw);save('summary',{input:[...new Set(raw.input.map(r=>r.title+':'+r.channel))].map(group=>({group,cdpToFrame:stats(raw.input.filter(r=>r.title+':'+r.channel===group).map(r=>r.cdpToFrame))})),events:stats(raw.events.filter(r=>r.frame&&r.visible).map(r=>r.frame-r.start)),previews:raw.previews,opens:raw.opens,errors});
 }
}catch(e){raw.failures.push({time:new Date().toISOString(),error:e.stack});raw.runtimeErrors=errors;try{raw.events=await evaluate(`__t13?.samples`);raw.workers=await evaluate(`__t13?.workers`);raw.failureUI=await evaluate(`({backup:document.querySelector('.backup-dialog')?.textContent,phase:document.querySelector('[data-backup-phase]')?.dataset.backupPhase})`);fs.writeFileSync(path.join(out,'failed.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));}catch{}save('failed',raw);throw e}finally{socket.close()}
