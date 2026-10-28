// Observe the actual guarded close from before WM_CLOSE through renderer exit.
// Bounded records contain phase names/times only, never document text/IPC args.
// A separate pre-close file preserves all test-only performance telemetry.
import fs from 'node:fs';
import path from 'node:path';
const [out, appId, port, pidText, run] = process.argv.slice(2);
if (!appId?.startsWith('com.mosaicmind.releasesmoke.')) throw Error('Independent identity required');
const target = path.join(out, `${run}-close-trace.json`), ready = path.join(out, `${run}-close-watch-ready.json`);
const observations = path.join(out, `${run}-renderer-observations.json`);
if ([target, ready, observations].some(file => fs.existsSync(file))) throw Error('Fresh close evidence required');
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p => p.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(p.url));
if (!page) throw Error('No renderer');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });
let sequence = 0; const pending = new Map();
const evidence = { appId, pid: Number(pidText), startedAt: new Date().toISOString(), stages: [], events: [], native: [], disconnected: false };
const save = () => fs.writeFileSync(target, JSON.stringify(evidence, null, 2));
socket.onmessage = event => {
  const m = JSON.parse(event.data), p = pending.get(m.id);
  if (p) { pending.delete(m.id); clearTimeout(p.timer); m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result); }
  if (m.method === 'Runtime.bindingCalled' && m.params.name === '__recordClose') {
    const entry = JSON.parse(m.params.payload), list = evidence[entry.kind];
    if (Array.isArray(list) && list.length < 128) { list.push(entry.value); save(); }
  }
};
const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => reject(Error('Close watch setup timeout')), 8000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
try {
  await call('Runtime.enable');
  const response = await call('Runtime.evaluate', { expression: `window.__TAURI_INTERNALS__.invoke('draft_recovery_environment')`, awaitPromise: true, returnByValue: true });
  const identity = response.result.value;
  if (identity.appId !== appId || identity.pid !== Number(pidText) || path.resolve(identity.database).toLowerCase() !== path.resolve(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase()) throw Error('Close watch identity mismatch');
  await call('Runtime.addBinding', { name: '__recordClose' });
  await call('Runtime.evaluate', { expression: `(()=>{
    let active=false,count=0; const record=(kind,value)=>{if(count++<128)__recordClose(JSON.stringify({kind,value}))};
    window.addEventListener('mosaicmind:close-stage',e=>{active=true;record('stages',e.detail)});
    const original=window.__TAURI_INTERNALS__.invoke;
    const wrapped=async function(name,args,...rest){const track=active; if(track)record('native',{name,state:'start',time:performance.now()});try{const value=await original.call(this,name,args,...rest);if(track)record('native',{name,state:'complete',time:performance.now()});return value}catch(error){if(track)record('native',{name,state:'failed',time:performance.now()});throw error}};
    window.__TAURI_INTERNALS__.invoke=wrapped;
    record('events',{state:'native-observer-setup',installed:window.__TAURI_INTERNALS__.invoke===wrapped,writable:Object.getOwnPropertyDescriptor(window.__TAURI_INTERNALS__,'invoke')?.writable===true,time:performance.now()});
    return original.call(window.__TAURI_INTERNALS__,'plugin:event|listen',{event:'tauri://close-requested',target:{kind:'Window',label:'main'},handler:window.__TAURI_INTERNALS__.transformCallback(()=>{active=true;record('events',{state:'received',time:performance.now()})})});
  })()`, awaitPromise: true });
  // Read only after the workload has finished and before the HWND request.
  // No GC, profiling, persistence mutation or timeout change is involved.
  const telemetry = await call('Runtime.evaluate', { expression: `(()=>{const t=globalThis.__t13;return t?{available:true,time:performance.now(),inputFrames:(t.samples??[]).map(({data,...sample})=>({...sample,dataUtf16:data?.length??0})),longTasks:t.longTasks??[],workers:t.workers??[],liveWorkers:t.live,urls:t.urls,activeElements:document.querySelectorAll('*').length,previewCache:[...document.querySelectorAll('[data-cache-entries]')].map(n=>({entries:+n.dataset.cacheEntries,bytes:+n.dataset.cacheBytes}))}:{available:false}})()`, returnByValue: true });
  if (telemetry.exceptionDetails) throw Error('Pre-close telemetry failed');
  const requests = await call('Runtime.evaluate', { expression: 'globalThis.__t13?.requests??[]', returnByValue: true });
  fs.writeFileSync(observations, JSON.stringify({ appId, pid: Number(pidText), recordedAt: new Date().toISOString(), boundary: 'After workload, before normal close request; complete instrumented long-task and Worker metadata lists, no GC or product mutation.', ...telemetry.result.value, requests: requests.result.value }, null, 2), { flag: 'wx' });
  save(); fs.writeFileSync(ready, JSON.stringify({ verified: true, identity }));
  await new Promise(resolve => {
    const timer = setTimeout(() => { evidence.deadlineReached = true; resolve(); }, 35000);
    socket.onclose = () => { evidence.disconnected = true; clearTimeout(timer); resolve(); };
  });
} finally { save(); socket.close(); }
