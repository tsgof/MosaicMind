import fs from 'node:fs';
import path from 'node:path';
const [out, port] = process.argv.slice(2), wait = ms => new Promise(r => setTimeout(r, ms));
const save = (name, value) => fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(value, null, 2));
const result = { actualExternalReader: 'VS Code built-in Markdown preview', passed: false, contexts: [], boundary: 'Actual external GUI; native shortcut result is separate. CDP may activate the actual Open Preview UI and reads rendered DOM/decoded image dimensions. No Markdown parsing substitute.' };
let socket;
let call;
try {
 let page;
 for (let n = 0; n < 200; n++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page' && t.url.includes('workbench')); } catch {} if (page) break; await wait(100); }
 if (!page) throw Error('Isolated reader workbench CDP missing');
 socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r,j) => {socket.onopen=r;socket.onerror=j;});
 let seq = 0; const pending = new Map(), contexts = new Map(), sessions = new Set();
 call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq, timer=setTimeout(()=>{pending.delete(id);reject(Error('Reader CDP timeout '+method));},10000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 socket.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}else if(m.method==='Runtime.executionContextCreated'){contexts.set((m.sessionId??'')+':'+m.params.context.id,{sessionId:m.sessionId,context:m.params.context});}else if(m.method==='Target.attachedToTarget'){sessions.add(m.params.sessionId);call('Runtime.enable',{},m.params.sessionId).catch(()=>{});call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},m.params.sessionId).catch(()=>{});}};
 await call('Runtime.enable');await call('Page.enable');
 result.workbenchTarget={title:page.title,url:page.url};
 let activation;
 for(let n=0;n<100;n++){
  activation=await call('Runtime.evaluate',{expression:`(()=>{const button=[...document.querySelectorAll('[aria-label]')].find(n=>/Open Preview|打开预览|侧边预览/.test(n.getAttribute('aria-label')));if(!button)return {clicked:false,title:document.title,labels:[...document.querySelectorAll('[aria-label]')].map(n=>n.getAttribute('aria-label'))};const label=button.getAttribute('aria-label');button.click();return {clicked:true,label,title:document.title}})()`,returnByValue:true});
  if(activation.result?.value?.clicked)break;await wait(200);
 }
 result.previewUIActivation=activation.result?.value;
 await call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true});
 let preview;
 for(let n=0;n<120;n++){
  for(const c of [...contexts.values()]){
   try{const r=await call('Runtime.evaluate',{expression:`(()=>{const body=document.querySelector('.markdown-body');if(!body)return null;return {title:document.title,url:location.href,text:body.textContent,images:[...body.querySelectorAll('img')].map(i=>({src:i.getAttribute('src'),resolved:i.currentSrc,complete:i.complete,width:i.naturalWidth,height:i.naturalHeight}))}})()`,contextId:c.context.id,returnByValue:true},c.sessionId);if(r.result?.value){preview=r.result.value;break;}}catch{}
  }
  if(preview?.images.length&&preview.images.every(i=>i.complete&&i.width>0))break;await wait(250);
 }
 result.contexts=[...contexts.values()].map(c=>({sessionId:c.sessionId,id:c.context.id,origin:c.context.origin,name:c.context.name}));result.preview=preview;
 fs.writeFileSync(path.join(out,'external-reader.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 if(!preview?.text.includes('H1 与标题独立')||preview.images.length<4||!preview.images.every(i=>i.complete&&i.width>0))throw Error('External preview did not render complete synthetic content/relative images');
 result.passed=true;
}catch(e){result.error=e.stack;process.exitCode=1;try{if(call)fs.writeFileSync(path.join(out,'external-reader-failed.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));}catch{}}finally{save('reader-results',result);socket?.close();}
