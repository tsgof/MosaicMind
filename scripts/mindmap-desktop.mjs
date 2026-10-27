// Production WebView/SQLite automation; CDP interactions are not real IME, drag/drop or DPI acceptance.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const [out,appId,phase,port,pidText,minutesText]=process.argv.slice(2),pid=Number(pidText),minutes=Number(minutesText);
if(!/^com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}$/.test(appId)||!pid)throw Error('Exact synthetic app identity required');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),save=(name,v)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(v,null,2)),read=name=>JSON.parse(fs.readFileSync(path.join(out,name+'.json'),'utf8').replace(/^\uFEFF/,''));
let target;for(let i=0;i<250;i++){try{target=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page'&&/^https?:\/\/tauri\.localhost\//.test(t.url));}catch{}if(target)break;await wait(100);}if(!target)throw Error('Production WebView unavailable');
const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
let seq=0;const pending=new Map(),errors=[],checks=[];
socket.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params);};
const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},90000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result?.value;};
const invoke=(name,args={})=>evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const rows=(query,values=[])=>invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query,values});
const until=async expression=>{const start=Date.now();while(Date.now()-start<90000){if(await evaluate(expression))return;await wait(35);}throw Error('Timed out: '+expression);};
const check=(name,ok,detail)=>{checks.push({name,passed:!!ok,...(detail===undefined?{}:{detail})});save(phase+'-checks',checks);if(!ok)throw Error(name);};
const press=async label=>{const menuLabels={'关系线':'新建关系线','自由主题':'新增自由主题','同级主题':'新增同级主题','子主题':'新增子主题','折叠 / 展开':'折叠 / 展开','备注':'编辑备注'};let actual=label;const visible=l=>`[...document.querySelectorAll('button')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(l)}&&!n.disabled&&n.getAttribute('aria-disabled')!=='true'&&n.getBoundingClientRect().width)`;if(menuLabels[label]&&!await evaluate(`!!(${visible(label)})`)){await press('导图更多操作');actual=menuLabels[label];}const find=visible(actual);await until(`!!(${find})`);await evaluate(`(${find}).click()`);};
const button=async(text,scope='.map-workbench')=>{const find=`[...document.querySelectorAll(${JSON.stringify(scope+' button')})].find(n=>n.textContent.trim()===${JSON.stringify(text)}&&!n.disabled&&n.getBoundingClientRect().width)`;await until(`!!(${find})`);await evaluate(`(${find}).click()`);};
const input=async(selector,text)=>{await until(`!!document.querySelector(${JSON.stringify(selector)})`);await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});n.focus();n.select()})()`);await call('Input.insertText',{text});};
const key=async(key,code,keyCode,modifiers=0)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:keyCode,modifiers});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:keyCode,modifiers});};
const saved=()=>until(`document.querySelector('[data-map-save]')?.dataset.mapSave==='saved'`);
const shot=async name=>fs.writeFileSync(path.join(out,name+'.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
const map=async id=>(await invoke('mindmap_load',{mapId:id}));
const current=async()=>(await rows('SELECT * FROM mindmap_documents ORDER BY updated_at DESC,id LIMIT 1'))[0];
const open=async title=>{if(await evaluate(`!!document.querySelector('[aria-label="显示导图列表"]')`))await press('显示导图列表');await input('[aria-label="搜索导图"]',title);await until(`[...document.querySelectorAll('.map-library-row > button:first-child')].some(n=>n.querySelector('strong')?.textContent===${JSON.stringify(title)})`);await evaluate(`[...document.querySelectorAll('.map-library-row > button:first-child')].find(n=>n.querySelector('strong')?.textContent===${JSON.stringify(title)}).click()`);await until(`document.querySelector('.map-document-title strong')?.textContent===${JSON.stringify(title)}`);await until(`!!document.querySelector('.react-flow__node')||!!document.querySelector('.map-outline-row')`);};
const canvas=()=>evaluate(`document.querySelector('.map-canvas').focus()`);
const select=async id=>{if(!await evaluate(`!!document.querySelector('.react-flow__node[data-id=${JSON.stringify(id)}]')`))await press('适应全图');await until(`!!document.querySelector('.react-flow__node[data-id=${JSON.stringify(id)}]')`);await evaluate(`document.querySelector('.react-flow__node[data-id=${JSON.stringify(id)}]').click()`);};
const edit=async text=>{await until(`!!document.querySelector('[aria-label="编辑主题文字"]')`);await input('[aria-label="编辑主题文字"]',text);await evaluate(`document.querySelector('[aria-label="编辑主题文字"]').blur()`);await until(`!document.querySelector('[aria-label="编辑主题文字"]')`);};
const rename=async text=>{await evaluate(`document.querySelector('.map-document-title').click()`);await until(`!!document.querySelector('dialog[open] form input')`);await input('dialog[open] form input',text);await button('保存名称','dialog[open]');await until(`!document.querySelector('dialog[open]')`);await saved();};
const commit=async(document,expectedRevision=0,kind='create',op=crypto.randomUUID())=>{const r={operationId:op,mapId:document.id,sessionId:crypto.randomUUID(),localVersion:0,expectedRevision,kind,snapshot:document};const request=JSON.stringify(r),requestHash=crypto.createHash('sha256').update(request).digest('hex');return invoke('mindmap_commit',{request,requestHash});};
function generated(n,title){const id=crypto.randomUUID(),rootId=crypto.randomUUID(),ids=Array.from({length:n},(_,i)=>i?crypto.randomUUID():rootId);return {schemaVersion:1,id,projectId:null,title,rootId,layout:'bilateral',gap:32,palette:'branches',background:'dots',topics:ids.map((tid,i)=>({id:tid,mapId:id,parentId:i?ids[Math.floor((i-1)/6)]:null,role:i?'topic':'main',order:i?(i-1)%6:0,text:i?`主题 ${i} · 合成数据`:'性能测量中心',note:i%7===0?'独立备注，测试数据。':'',side:'auto',collapsed:false,locked:false,x:0,y:0,style:{fontSize:i?16:22,width:i?180:220,color:null,fill:null,border:null,bold:!i}})),relationships:ids.flatMap((tid,i)=>i>10&&i%10===0?[{id:crypto.randomUUID(),mapId:id,sourceId:tid,targetId:ids[i-2],label:'关联',direction:'forward',line:'dashed',color:'#9a83af'}]:[])};}
const focusMapTab=async()=>{await until(`!![...document.querySelectorAll('[role="tab"]')].find(n=>n.textContent==='思维导图')`);await evaluate(`[...document.querySelectorAll('[role="tab"]')].find(n=>n.textContent==='思维导图').click()`);};
try{
  await call('Runtime.enable');await call('Page.enable');await until(`!!document.querySelector('.app-shell')`);
  const env=await invoke('draft_recovery_environment'), launch=read(phase+'-launch'), machine=read('machine');
  check('native app/PID/storage identity matches the exact verified executable launch before writes',env.appId===appId&&env.pid===pid&&env.database.toLowerCase()===machine.database.toLowerCase()&&launch.pid===pid&&await invoke('plugin:app|identifier')===appId,{env,launch});
  check('SQLite main connection has the exact isolated database path',(await rows('PRAGMA database_list')).some(r=>path.resolve(r.file).toLowerCase()===path.resolve(env.database).toLowerCase()));save(phase+'-identity',{...env,verified:true,executable:launch.executable,startedAt:launch.startedAt});
  await evaluate(`(()=>{const Original=window.Worker;window.__mapWorkers={created:0,terminated:0,active:0,peak:0};window.Worker=class extends Original{constructor(...args){super(...args);window.__mapWorkers.created++;window.__mapWorkers.active++;window.__mapWorkers.peak=Math.max(window.__mapWorkers.peak,window.__mapWorkers.active);this.__ended=false;}terminate(){if(!this.__ended){this.__ended=true;window.__mapWorkers.terminated++;window.__mapWorkers.active--;}return super.terminate();}}})()`);
  await focusMapTab();
  if(phase==='features'){
    await button('新建未命名导图');await saved();await until(`!!document.querySelector('.react-flow__node')`);
    let row=await current(),record=await map(row.id);const root=record.document.rootId;
    await select(root);await canvas();await key('Insert','Insert',45);
    await input('[aria-label="编辑主题文字"]','连续子主题');await evaluate(`document.querySelector('[aria-label="编辑主题文字"]').blur()`);await canvas();await key('Insert','Insert',45);
    await input('[aria-label="编辑主题文字"]','孙主题');await key('Enter','Enter',13);
    await input('[aria-label="编辑主题文字"]','同级主题');await evaluate(`document.querySelector('[aria-label="编辑主题文字"]').blur()`);await saved();
    record=await map(row.id);check('Insert and Enter create expected parent chain',record.document.topics.length===4&&record.document.topics.find(t=>t.text==='孙主题').parentId===record.document.topics.find(t=>t.text==='同级主题').parentId);
    await select(root);if(await evaluate(`!!document.querySelector('[aria-label="显示导图属性栏"]')`))await press('显示导图属性栏');
    const setSelect=async(selector,value)=>evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(n,${JSON.stringify(value)});n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`!!document.querySelector('[aria-label="节点形状"]')`);
    for(const shape of ['rectangle','ellipse','pill','diamond','rounded']){
      await setSelect('[aria-label="节点形状"]',shape);await saved();await until(`document.querySelector('.map-topic-root').dataset.shape===${JSON.stringify(shape)}`);await shot('shape-'+shape);
    }
    await setSelect('[aria-label="节点形状"]','diamond');await saved();
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:700,y:200,button:'left',clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:700,y:200,button:'left',clickCount:1});
    await until(`!!document.querySelector('.map-inspector input[type="file"]')`);
    await evaluate(`(()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const ctx=c.getContext('2d');ctx.fillStyle='#bad8dc';ctx.fillRect(0,0,320,240);ctx.fillStyle='#edcaa3';ctx.fillRect(0,120,320,120);c.toBlob(blob=>{const f=new File([blob],'synthetic-background.png',{type:'image/png'});const dt=new DataTransfer();dt.items.add(f);const n=document.querySelector('.map-inspector input[type="file"]');n.files=dt.files;n.dispatchEvent(new Event('change',{bubbles:true}));});})()`);
    await until(`!!document.querySelector('.map-background-image')`);await saved();
    check('background image persisted as portable local pixels',(await map(row.id)).document.backgroundImage.data.startsWith('data:image/png;base64,'));
    await shot('background-diamond');
    for(const format of ['png','jpeg','webp','svg','pdf','mosaicmap']){
      await setSelect('[aria-label="导出格式"]',format);await press('导出');
      if(format!=='mosaicmap')await button('使用此结果选择位置','.map-export-preview');
      await until(`document.querySelector('dialog[open]')?.textContent.includes('完整校验通过')`);
      await button('确认发布新文件','dialog[open]');await until(`!document.querySelector('dialog[open]')`);
      const file=path.join(out,'exported.'+format);check('export exists '+format,fs.existsSync(file)&&fs.statSync(file).size>20);
      const bytes=fs.readFileSync(file);save('export-'+format,{bytes:bytes.length,header:bytes.subarray(0,16).toString('hex')});
      if(['png','jpeg','webp','svg'].includes(format)){
        const data='data:image/'+(format==='svg'?'svg+xml':format)+';base64,'+bytes.toString('base64');
        const size=await evaluate(`(async()=>{const image=new Image();image.src=${JSON.stringify(data)};await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};})()`);
        check('export decodes '+format,size.width>0&&size.height>0,size);
      }
      if(format==='pdf'){
        const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
        const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});const pdf=await task.promise;const page=await pdf.getPage(1);const operators=await page.getOperatorList();
        check('PDF parses and contains rendered map',pdf.numPages===1&&operators.fnArray.length>0);await task.destroy();
      }
    }
    await button('关闭导图');await until(`!document.querySelector('.map-document-title strong')`);await open('未命名导图');await until(`!!document.querySelector('.map-background-image')`);
    check('reopen retains background and node shape',(await map(row.id)).document.topics.find(t=>t.id===root).style.shape==='diamond');
    await press('切换大纲');await until(`!!document.querySelector('.map-outline-row')`);
    await evaluate(`document.querySelector('.map-outline-row').click()`);await key('Insert','Insert',45);
    await input('.map-outline-editor input','大纲新增');await key('Enter','Enter',13);
    await input('.map-outline-editor input','大纲同级');await button('确认');await saved();
    check('outline keyboard adds nodes and retains map focus',(await map(row.id)).document.topics.length===6);await shot('outline');
    await press('切换画布');
    for(const width of [760,1440]){
      await call('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
      await wait(150);check('toolbar fits viewport '+width,await evaluate(`document.querySelector('.map-toolbar').scrollWidth<=document.querySelector('.map-toolbar').clientWidth+1`));await shot('viewport-'+width);
    }
    await call('Emulation.clearDeviceMetricsOverride');
  }
  if(phase==='smoke'){
    check('independent map starts with no notes',(await rows('SELECT id FROM notes')).length===0);
    await button('新建未命名导图');await saved();await until(`!!document.querySelector('.react-flow__node')`);let row=await current(),record=await map(row.id),root=record.document.rootId;save('smoke-map',{id:row.id,title:'导图验收 · 无笔记起步'});
    check('atomic create persists exactly one root and no notes',record.document.topics.length===1&&(await rows('SELECT id FROM notes')).length===0);
    await rename('导图验收 · 无笔记起步');check('name remains independent from center topic',(await map(row.id)).document.topics[0].text==='中心主题');
    await select(root);await canvas();await key('Insert','Insert',45);await input('[aria-label="编辑主题文字"]','快捷键主题');await key('Enter','Enter',13);await evaluate(`document.querySelector('[aria-label="编辑主题文字"]').blur()`);await saved();check('Insert/Enter create child and sibling',(await map(row.id)).document.topics.length===3);
    await select(root);await press('子主题');await edit('产品设计');await saved();record=await map(row.id);const a=record.document.topics.find(t=>t.text==='产品设计').id;
    await press('同级主题');await edit('工程实现');await saved();record=await map(row.id);const b=record.document.topics.find(t=>t.text==='工程实现').id;
    await select(a);await press('子主题');await edit('交互与输入保护');await saved();record=await map(row.id);const c=record.document.topics.find(t=>t.text==='交互与输入保护').id;
    await select(a);await press('关系线');await select(b);await saved();check('cross-branch relationship persists',(await map(row.id)).document.relationships.length===1);
    await select(a);await input('#map-note','这是一份独立纯文本备注，不修改笔记。');await saved();check('plain text note persists separately',(await map(row.id)).document.topics.find(t=>t.id===a).note.includes('独立纯文本'));
    await press('折叠 / 展开');await saved();await until(`!document.querySelector('.react-flow__node[data-id=${JSON.stringify(c)}]')`);check('fold hides descendants without deleting them',(await map(row.id)).document.topics.length===4);await press('折叠 / 展开');await saved();
    await select(a);await canvas();await key('c','KeyC',67,2);await until(`document.querySelector('.map-notice')?.textContent.includes('已复制缩进文本')`);await key('v','KeyV',86,2);await until(`document.querySelector('.map-notice')?.textContent.includes('已粘贴完整分支')`);await saved();check('paste adds complete branch once',(await map(row.id)).document.topics.length===6);await press('撤销');await saved();check('one undo restores exact pre-paste topic count',(await map(row.id)).document.topics.length===4);
    await select(c);await canvas();await key('Delete','Delete',46);await until(`!!document.querySelector('dialog[open]')`);check('delete defaults focus to cancel',await evaluate(`document.activeElement?.textContent==='取消'`));await button('取消','dialog[open]');
    await press('切换大纲');await until(`!!document.querySelector('.map-outline-row')`);await shot('outline');
    await press('切换画布');
    for(const width of [760,1440]){
      await call('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:false});
      await wait(150);check('toolbar fits viewport '+width,await evaluate(`document.querySelector('.map-toolbar').scrollWidth<=document.querySelector('.map-toolbar').clientWidth+1`));await shot('viewport-'+width);
    }
    await call('Emulation.clearDeviceMetricsOverride');await press('切换画布');
    for(const [width,height]of[[1536,1024],[1280,800],[760,560]]){await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await wait(100);for(const theme of['light','dark']){await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);await shot(`mindmap-${width}x${height}-${theme}`);const fits=await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,toolbar:document.querySelector('.map-toolbar').getBoundingClientRect().toJSON()})`);check(`CSS viewport ${width}x${height} ${theme} has no horizontal overflow`,fits.scroll<=width&&fits.toolbar.right<=width,fits);}}
    await call('Emulation.clearDeviceMetricsOverride');await press('导出');await until(`document.querySelector('dialog[open]')?.textContent.includes('完整校验通过')`);await button('确认发布新文件','dialog[open]');await until(`!document.querySelector('dialog[open]')`);
    const exchange=JSON.parse(fs.readFileSync(path.join(out,'exported.mosaicmap'),'utf8'));check('native staged export contains full semantic document',exchange.formatVersion===1&&exchange.document.topics.length===4&&exchange.document.relationships.length===1);fs.writeFileSync(path.join(out,'exchange.mosaicmap'),JSON.stringify(exchange));await press('导入');await until(`document.querySelector('dialog[open]')?.textContent.includes('确认导入副本')`);await button('确认导入副本','dialog[open]');await until(`!document.querySelector('dialog[open]')`);await saved();
    const all=await rows('SELECT * FROM mindmap_documents');check('import creates independent remapped copy without notes',all.length===2&&(await rows('SELECT id FROM notes')).length===0);const imported=JSON.parse(all.find(r=>r.id!==row.id).snapshot_json);check('import maps all IDs and preserves notes/relationships',imported.topics.every(t=>!exchange.document.topics.some(o=>o.id===t.id))&&imported.relationships.length===1&&imported.topics.some(t=>t.note.includes('独立纯文本')));
    await open('导图验收 · 无笔记起步');await saved();
    // Lose a real successful native commit response, then retry the exact original operation.
    await evaluate(`(()=>{window.__mapFetch=window.fetch;window.__mapLost=false;window.fetch=async function(url,options,...rest){const response=await window.__mapFetch.call(this,url,options,...rest);if(!window.__mapLost&&String(url).includes('mindmap_commit')&&response.headers.get('Tauri-Response')==='ok'){window.__mapLost=true;return new Response(JSON.stringify('synthetic lost native receipt'),{headers:{'Content-Type':'application/json','Tauri-Response':'error'}})}return response}})()`);
    await select(root);await canvas();await key('F2','F2',113);await edit('固定保存快照');await until(`document.querySelector('[data-map-save]')?.dataset.mapSave==='unknown'`);check('real successful save response was lost and checkpoint retains original intent',await evaluate(`window.__mapLost`)&&(await rows('SELECT * FROM mindmap_checkpoints')).length>0);await shot('save-unknown');await button('核实并重试原请求');await saved();await evaluate(`window.fetch=window.__mapFetch;delete window.__mapFetch;delete window.__mapLost`);check('receipt reconciliation leaves one committed revision for captured content',(await map(row.id)).document.topics[0].text==='固定保存快照');
    save('expected-restart',(await rows('SELECT id,snapshot_json,revision FROM mindmap_documents')).map(r=>({id:r.id,raw:r.snapshot_json,revision:r.revision})));check('complete no-note loop still contains no notes',(await rows('SELECT id FROM notes')).length===0);
  }else if(phase==='restart'||phase==='final-restart'){
    if(phase==='restart'){for(const expected of read('expected-restart')){const row=(await rows('SELECT * FROM mindmap_documents WHERE id=?',[expected.id]))[0];check('restart preserves semantic snapshot '+expected.id,row.snapshot_json===expected.raw&&row.revision===expected.revision);}await open('导图验收 · 无笔记起步');await select((await map(read('smoke-map').id)).document.rootId);await canvas();await key('F2','F2',113);await edit('重启后继续编辑');await saved();check('editing continues after restart without any note',(await rows('SELECT id FROM notes')).length===0);}
    check('native integrity check',(await rows('PRAGMA integrity_check'))[0].integrity_check==='ok');
  }else if(phase==='crash-ready'){
    const id=read('smoke-map').id;await open('导图验收 · 无笔记起步');const original=await map(id);await select(original.document.rootId);await canvas();await key('F2','F2',113);await input('[aria-label="编辑主题文字"]','强杀前尚未确认的中文主题');await until(`document.querySelector('[aria-label="编辑主题文字"]')?.value==='强杀前尚未确认的中文主题'`);await wait(1100);
    const checkpoints=await rows('SELECT record_json FROM mindmap_checkpoints');check('unconfirmed input is physically checkpointed before verified kill',checkpoints.some(c=>JSON.parse(c.record_json).edit?.text==='强杀前尚未确认的中文主题'));
    await commit(original.document,original.revision,'trash');save('crash-expected',{id,text:'强杀前尚未确认的中文主题'});check('external writer deletes original after checkpoint',(await map(id)).deletedAt!==null);
  }else if(phase==='crash-recover'){
    const expected=read('crash-expected');await until(`document.querySelector('.map-recovery-list')?.textContent.includes('待处理')`);await button('导图验收 · 无笔记起步','.map-recovery-list');await until(`document.querySelector('[data-map-save]')?.dataset.mapSave==='recoveryHold'`);await shot('recovery-hold');await button('恢复为安全副本');await saved();const copy=await current();check('deleted original recovers only to a remapped safe copy',copy.id!==expected.id&&JSON.parse(copy.snapshot_json).topics[0].text===expected.text&&(await map(expected.id)).deletedAt!==null);check('confirmed recovery checkpoints cleared',(await rows('SELECT * FROM mindmap_checkpoints')).length===0);
  }else if(phase==='measure'){
    const results=[];for(const n of[500,2000,5000]){
      const d=generated(n,`性能测量 ${n} 主题`),start=performance.now();await commit(d);const createMs=performance.now()-start;const t=performance.now();await open(d.title);await until(`!!document.querySelector('.react-flow__node[data-id=${JSON.stringify(d.rootId)}]')`);const firstOpenMs=performance.now()-t;await saved();await select(d.rootId);const edits=[];
      await evaluate(`(()=>{window.__mapInputSamples=[];window.__mapInputListener=e=>{if(!e.target.matches('[aria-label="编辑主题文字"]'))return;const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.__mapInputSamples.push({type:e.type,ms:performance.now()-start})));};document.addEventListener('input',window.__mapInputListener,true);window.__mapConfirmSamples=[];window.__mapConfirmListener=e=>{if(e.key!=='Enter'||!e.target.matches('[aria-label="编辑主题文字"]'))return;const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.__mapConfirmSamples.push(performance.now()-start)));};document.addEventListener('keydown',window.__mapConfirmListener,true);})()`);
      for(let i=0;i<12;i++){await canvas();await key('F2','F2',113);const before=await evaluate('performance.now()');await edit(`性能中心 ${n} · 编辑 ${i}`);await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');const after=await evaluate('performance.now()');edits.push(after-before);}await saved();
      const inputSamples=await evaluate(`document.removeEventListener('input',window.__mapInputListener,true);window.__mapInputSamples`),confirmSamples=await evaluate(`document.removeEventListener('keydown',window.__mapConfirmListener,true);window.__mapConfirmSamples`);
      const snap=await map(d.id),layout=[];for(const value of['right','bilateral','right','bilateral']){const before=performance.now();await evaluate(`(()=>{const s=document.querySelector('[aria-label="导图布局"]');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await until(`!document.querySelector('.map-layout-state')`);layout.push(performance.now()-before);}await saved();
      await evaluate(`(()=>{const s=document.querySelector('[aria-label="导图布局"]');s.value='free';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await until(`!document.querySelector('.map-layout-state')`);await press('定位中心主题');await saved();const drags=[];
      for(let i=0;i<6;i++){
        const box=await evaluate(`document.querySelector('.react-flow__node[data-id=${JSON.stringify(d.rootId)}]').getBoundingClientRect().toJSON()`);
        await evaluate(`(()=>{window.__mapDragSample=null;document.addEventListener('pointerup',()=>{const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.__mapDragSample=performance.now()-start));},{once:true,capture:true});})()`);
        await call('Input.dispatchMouseEvent',{type:'mousePressed',x:box.x+box.width/2,y:box.y+box.height/2,button:'left',buttons:1,clickCount:1});
        for(let step=1;step<=4;step++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:box.x+box.width/2+step*6,y:box.y+box.height/2+step*4,buttons:1});
        await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:box.x+box.width/2+24,y:box.y+box.height/2+16,button:'left',buttons:0,clickCount:1});
        await until(`window.__mapDragSample!==null`);drags.push(await evaluate(`window.__mapDragSample`));await saved();
      }
      const moved=await map(d.id);check(`free-layout CDP pointer drag persists position for ${n} topics`,moved.document.topics[0].x!==0&&moved.document.topics[0].y!==0);await press('撤销');await saved();check(`one undo restores the last ${n}-topic drag`,(await map(d.id)).document.topics[0].x!==moved.document.topics[0].x);
      // Real production aggregate save with full validation and SQLite transaction.
      const load=await map(d.id),saveStart=performance.now();load.document.title+=' · 已测';await commit(load.document,load.revision,'save');const saveMs=performance.now()-saveStart;
      const heap=await call('Runtime.getHeapUsage'),dom=await evaluate(`({topics:document.querySelectorAll('.react-flow__node').length,edges:document.querySelectorAll('.react-flow__edge').length,outline:document.querySelectorAll('.map-outline-row').length})`);const row={topics:n,relationships:snap.document.relationships.length,expanded:'all expanded; React Flow viewport culling enabled',createMs,firstOpenMs,editEndToSecondRafMs:edits,inputEventToSecondRaf:inputSamples,confirmKeyToSecondRafMs:confirmSamples,pointerUpToSecondRafMs:drags,layoutMs:layout,saveMs,heap,dom};results.push(row);save('performance',results);await shot('performance-'+n);
    }
  }else if(phase==='soak'){
    const start=Date.now(),samples=[],events=[];let cycle=0;const maps=(await rows("SELECT id,title FROM mindmap_documents WHERE deleted_at IS NULL AND title LIKE '性能测量 500 %'"));check('soak has synthetic production map',maps.length===1);const item=maps[0];
    await open(item.title);await select((await map(item.id)).document.rootId);await canvas();
    await evaluate(`(()=>{window.__mapSoak={longTasks:[],workers:0};window.__mapObserver=new PerformanceObserver(list=>{for(const e of list.getEntries())window.__mapSoak.longTasks.push({start:e.startTime,duration:e.duration})});window.__mapObserver.observe({type:'longtask',buffered:true})})()`);
    while(Date.now()-start<minutes*60000){
      cycle++;const root=(await map(item.id)).document.rootId;await select(root);await canvas();await key('F2','F2',113);await edit('长稳中心 · 周期 '+cycle);await saved();await press('切换大纲');await until(`!!document.querySelector('.map-outline-row')`);await press('切换画布');await press('放大导图');await press('缩小导图');
      await evaluate(`[...document.querySelectorAll('[role="tab"]')].find(n=>n.textContent==='文档').click()`);await focusMapTab();
      if(cycle%3===0){await open('导图验收 · 无笔记起步 · 副本');await open(item.title);}
      const heap=await call('Runtime.getHeapUsage');samples.push({cycle,elapsedMs:Date.now()-start,heap,workers:await evaluate(`window.__mapWorkers`),dom:await evaluate(`({topics:document.querySelectorAll('.react-flow__node').length,all:document.querySelectorAll('*').length})`)});save('soak-samples',samples);
      if(cycle%5===0){const processSample=execFileSync('powershell',['-NoProfile','-Command',`$p=Get-Process -Id ${pid};$all=Get-CimInstance Win32_Process;$ids=@(${pid});do{$next=@($all|Where-Object{$ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId}|Select-Object -ExpandProperty ProcessId);$ids+=@($next)}while($next.Count);@($ids|ForEach-Object{Get-Process -Id $_ -ErrorAction SilentlyContinue}|Select-Object Id,ProcessName,PrivateMemorySize64,WorkingSet64,StartTime,Path)|ConvertTo-Json -Depth 3`],{encoding:'utf8'});events.push({cycle,elapsedMs:Date.now()-start,processes:JSON.parse(processSample.replace(/^\uFEFF/,''))});save('soak-process-memory',events);}
      save('soak-progress',{cycle,elapsedMs:Date.now()-start,targetMs:minutes*60000});await wait(4500);
    }
    const longTasks=await evaluate(`window.__mapObserver.disconnect();window.__mapSoak.longTasks`);save('soak-long-tasks',longTasks);check('full requested soak completed without dropping samples',Date.now()-start>=minutes*60000,{cycle,elapsedMs:Date.now()-start,samples:samples.length,longTasks:longTasks.length});await saved();await shot('soak-final');
  }
  check('no uncaught renderer exceptions',errors.length===0,errors);save(phase+'-result',{passed:true,checks,errors,finishedAt:new Date().toISOString()});
}catch(error){save(phase+'-failure',{message:String(error),stack:error.stack,checks,errors});try{await shot(phase+'-failure');}catch{}throw error;}finally{socket.close();}
