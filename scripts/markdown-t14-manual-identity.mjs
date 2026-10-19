import fs from 'node:fs';import path from 'node:path';
const [out,appId,port,pidText]=process.argv.slice(2),pid=Number(pidText),root=path.join(process.env.APPDATA,appId),wait=ms=>new Promise(r=>setTimeout(r,ms));
if(!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t9\.run\d+$/.test(appId)||!pid)throw Error('Manual app must use the existing strict isolated namespace');
let page;for(let n=0;n<200;n++){try{page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.type==='page'&&/^https?:\/\/tauri\.localhost\//.test(p.url));}catch{}if(page)break;await wait(100);}if(!page)throw Error('Manual WebView absent');
const socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
let seq=0;const pending=new Map();socket.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
const evaluate=expression=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('Manual identity timeout'));},30000);pending.set(id,{resolve:r=>r.exceptionDetails?reject(Error(JSON.stringify(r.exceptionDetails))):resolve(r.result?.value),reject,timer});socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));});
try{
 const invoke=(name,args={})=>evaluate(`__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`),env=await invoke('draft_recovery_environment');
 const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
 if(env.appId!==appId||env.pid!==pid||!same(env.database,path.join(root,'mosaicmind.db'))||!same(env.journalDirectory,path.join(root,'drafts-v1'))||!same(env.resourceDirectory,path.join(root,'assets'))||await invoke('plugin:app|identifier')!==appId)throw Error('Manual native path/PID identity mismatch');
 const db=await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'PRAGMA database_list',values:[]});if(!db.some(r=>same(r.file,env.database)))throw Error('Manual SQL identity mismatch');
 const result={...env,backups:path.join(root,'backups-v2'),verified:true,verifiedAt:new Date().toISOString(),webview:await evaluate(`({userAgent:navigator.userAgent,dpr:devicePixelRatio,width:innerWidth,height:innerHeight})`),boundary:'Read-only environment and PRAGMA checks. No synthetic input, no manual IME/DPI/reader pass inferred.'};
 fs.writeFileSync(path.join(out,'identity.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{socket.close();}
