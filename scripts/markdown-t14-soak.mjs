import { fileCommand } from './workbench-menu.mjs';
// Sustained, actual Release UI. Native selection results and explicit fault
// boundaries are fixtures; this module never calls a repository/service directly.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
export async function continuousUse(c) {
 const {out,appId,pid,minutes,raw,call,evaluate,until,invoke,sql,editor,open,click,button,key,saved,save,wait}=c;
 const timeline=[],counts={},started=Date.now(), deadline=started+minutes*60000;
 const record=(kind,detail={})=>{counts[kind]=(counts[kind]??0)+1;timeline.push({time:new Date().toISOString(),elapsed:Date.now()-started,kind,...detail});save('soak-timeline',{startedAt:new Date(started).toISOString(),elapsed:Date.now()-started,counts,timeline});};
 const press=async(label,scope='')=>{const q=`[...document.querySelectorAll(${JSON.stringify(scope?scope+' button':'button')})].find(b=>(b.getAttribute('aria-label')===${JSON.stringify(label)}||b.textContent.trim()===${JSON.stringify(label)})&&!b.disabled)`;await until(`!!(${q})`);await evaluate(`(${q}).click()`)};
 const focus=()=>evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`);
 const frames=()=>evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
 const noDialog=()=>until(`!document.querySelector('dialog[open]')`);
 const history=async()=>{
   await fileCommand(evaluate,until,'查看版本历史…');await until(`!!document.querySelector('.history-list button')`);
   if(await evaluate(`!![...document.querySelectorAll('.history-list button')].find(b=>b.textContent.trim()==='加载下一页历史'&&!b.disabled)`)){await press('加载下一页历史','.history-list');record('history-page');}
   await evaluate(`document.querySelector('.history-list button').click()`);await until(`document.querySelector('.history-detail')?.getAttribute('aria-busy')==='false'&&!![...document.querySelectorAll('.history-detail button')].find(b=>b.textContent.trim()==='安全预览')`);
   await press('与可见草稿比较','.history-detail');await until(`!!document.querySelector('[aria-label="精确源码差异"]')`);record('history-diff');
   await press('安全预览','.history-detail');await until(`!!document.querySelector('.history-preview .markdown-preview-body')`);record('history-preview');
   await press('返回编辑','.note-history-dialog');await noDialog();record('history-close');
 };
 const memory=async cycle=>{
   const metrics=await call('Performance.getMetrics'),dom=await call('Memory.getDOMCounters');
   const renderer=await evaluate(`({activeElements:document.querySelectorAll('*').length,activeEditorElements:document.querySelectorAll('.cm-editor *').length,live:__t13.live,urls:{...__t13.urls},previewCache:[...document.querySelectorAll('[data-cache-entries]')].map(n=>({entries:+n.dataset.cacheEntries,bytes:+n.dataset.cacheBytes})),heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null,images:document.querySelectorAll('img[src^="blob:"]').length,targets:__t13.workers.slice(-8),native:__t13.native?.slice(-50)})`);
   const processRows=JSON.parse(execFileSync('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/markdown-t13-process-memory.ps1','-RootPid',String(pid)],{encoding:'utf8'}).replace(/^\uFEFF/,''));
   raw.memory.push({cycle,time:new Date().toISOString(),elapsed:Date.now()-started,metrics,dom,renderer,processRows});
   save('soak-progress',{startedAt:new Date(started).toISOString(),elapsed:Date.now()-started,counts,timeline,memory:raw.memory});
 };
 const probe=async period=>{await open('T13-100k');await focus();const a=[];for(let i=0;i<100;i++){const start=performance.now();await key('v','KeyV',86);await frames();a.push(performance.now()-start);await wait(12)}await saved();record('input-probe',{period,samples:a});};
 const exportFixed=async index=>{
   const target=path.resolve(out,`soak-fixed-${index}.md`), source=await evaluate(`${editor}.state.doc.toString()`);
   fs.writeFileSync(path.join(out,'export-pick.json'),JSON.stringify(target));
   await fileCommand(evaluate,until,'原始 Markdown…','导出当前文档');
   await evaluate(`[...document.querySelectorAll('.export-dialog button')].find(b=>b.textContent.startsWith('返回编辑')).click()`);await noDialog();await focus();await key('f','KeyF',70);await saved();
   await click('查看导出任务');await until(`document.querySelector('[data-export-phase]')?.dataset.exportPhase==='ready'&&document.querySelector('[data-export-phase]')?.dataset.exportBusy==='false'`);await press('确认发布导出','.export-dialog');await until(`document.querySelector('[data-export-phase]')?.dataset.exportPhase==='published'`);
   if(!fs.readFileSync(target).equals(Buffer.from(source)))throw Error('Fixed export polluted by later edit');
   await press('关闭导出结果','.export-dialog');await noDialog();record('fixed-export',{target,bytes:Buffer.byteLength(source)});
 };
 const backupFixed=async()=>{
   const before=await sql('SELECT * FROM notes ORDER BY id');
   const fault=path.join(out,'backup-fault.txt');fs.writeFileSync(fault,'after-snapshot-pause');
   await fileCommand(evaluate,until,'本地备份与恢复…');await press('创建本地备份','.backup-dialog');
   for(let n=0;n<900;n++){if(fs.existsSync(fault+'.ready')&&fs.readFileSync(fault+'.ready','utf8')==='after-snapshot-pause')break;await wait(100);if(n===899)throw Error('Backup snapshot pause missing')}
   await evaluate(`[...document.querySelectorAll('.backup-dialog button')].find(b=>b.textContent.startsWith('返回编辑')).click()`);await noDialog();await focus();await key('b','KeyB',66);await saved();
   await history();fs.writeFileSync(fault,'');await fileCommand(evaluate,until,'本地备份与恢复…');await until(`['complete','failed','unknown','cancelled'].includes(document.querySelector('[data-backup-phase]')?.dataset.backupPhase)`);
   const terminal=await evaluate(`({phase:document.querySelector('[data-backup-phase]')?.dataset.backupPhase,error:document.querySelector('.backup-dialog [role="alert"]')?.textContent})`);save('soak-backup-terminal',terminal);if(terminal.phase!=='complete')throw Error('Backup terminal failure: '+JSON.stringify(terminal));
   const filename=await evaluate(`document.querySelector('.backup-output').textContent.match(/验证：(.+)。可复制/)[1]`),bytes=fs.readFileSync(filename),length=Number(bytes.readBigUInt64BE(8)),manifest=JSON.parse(bytes.subarray(80,80+length).toString());
   if(!isDeepStrictEqual(manifest.tables.notes.toSorted((a,b)=>a.id.localeCompare(b.id)),before))throw Error('Committed backup snapshot changed while editing');
   save('soak-backup',{filename,bytes:bytes.length,manifest});record('fixed-backup',{filename,bytes:bytes.length,records:manifest.tables.note_versions.length});
   await press('结束本次结果','.backup-dialog');await press('返回编辑','.backup-dialog');await noDialog();
 };
 await open('T13-small');await focus();
 prepareResourceFixtures(out);const fixtures=JSON.parse(fs.readFileSync(path.join(out,'resource-fixtures.json'),'utf8'));
 const resourceFiles=fixtures.files.filter(f=>f.relative=== '中文 🧩 [图] &()#.png'||f.relative==='真正照片.jpg'||f.relative==='普通附件 🧩 & [a].txt').map(f=>f.filename);
 fs.writeFileSync(path.join(out,'resource-pick.json'),JSON.stringify(resourceFiles));await click('插入当前文档资源');await press('确认准备资源','.resource-dialog');await until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===${resourceFiles.length}`);await press('插入就绪项到当前光标','.resource-dialog');await noDialog();await click('查看资源任务');await press('关闭资源结果','.resource-dialog');await noDialog();await saved();record('resource-ui-import',{files:resourceFiles.length});
 const small=(await sql("SELECT * FROM notes WHERE title='T13-small'"))[0],bindings=await sql('SELECT o.*,a.source FROM document_resource_operations o JOIN asset_records a ON a.id=o.asset_id WHERE o.note_id=?',[small.id]);
 const image=bindings.find(b=>b.mime==='image/png');if(!image)throw Error('PNG fixture missing');
 await focus();await call('Input.insertText',{text:'\n\n'+Array.from({length:24},(_,i)=>`\n## 图片周期 ${i}\n\n${'保留中文与 e\u0301 🧩 边界。'.repeat(8)}\n\n![周期](mosaicmind-resource:${image.id})\n`).join('')});await saved();record('image-viewport-fixture',{references:24});
 await probe('early');await open('T13-small');await exportFixed(0);await backupFixed();
 let cycle=0;let failureDone=false;
 while(Date.now()<deadline||cycle<2){
   const cycleAt=Date.now();
   for(const title of ['T13-small','T13-100k','T13-1MiB']){
     const switchMs=await open(title);record('switch',{title,ms:switchMs});
     for(const mode of ['源码','即时编辑','阅读预览','分栏']){await button(mode);record('display-mode',{mode})}
     if(title==='T13-small'||title==='T13-100k'&&cycle%3===0||title==='T13-1MiB'&&cycle%9===0){
       await click('页面与阅读');await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value=${cycle%2===0?"'standard'":"'auto'"};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await click('页面与阅读');await button('即时编辑');await focus();await key('q','KeyQ',81);await key('z','KeyZ',90,2);await key('y','KeyY',89,2);const t=performance.now();await saved();record('edit-undo-redo-save',{title,mode:'live',channel:cycle%2===0?'standard':'auto',saveFromLastKey:performance.now()-t});await button('分栏');
     }
     if(title==='T13-small'){
       await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
       for(const top of [0,1e9,0,1e9]){await evaluate(`document.querySelector('.markdown-preview-pane').scrollTop=${top}`);await frames();await wait(100);record('image-viewport');}
       await click('展开文档目录');await until(`!!document.querySelector('.markdown-outline button')`);await evaluate(`document.querySelector('.markdown-outline button').click()`);await click('收起文档目录');record('outline-jump');
       if(cycle%2===0){const before=await evaluate(`${editor}.state.doc.toString()`);await click('查找替换');await evaluate(`document.querySelector('[aria-label="查找文本"]').select()`);await call('Input.insertText',{text:'图片周期'});await press('下一个','.markdown-find');await press('展开替换','.markdown-find');await evaluate(`document.querySelector('[aria-label="替换为"]').select()`);await call('Input.insertText',{text:'图片往返'});await press('替换当前','.markdown-find');await click('查找替换');await focus();await key('z','KeyZ',90,2);if(await evaluate(`${editor}.state.doc.toString()`)!==before)throw Error('Find/replace undo changed source');await saved();record('find-replace-undo');}
       await history();
       if(cycle%5===0){await click('页面与阅读');await evaluate(`(()=>{const s=document.querySelector('select[aria-label="编辑字号"]');s.value=${cycle%10===0?16:15};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await click('页面与阅读');record('appearance');}
       if(cycle%8===0&&minutes>=30){const end=Date.now()+65_000;await focus();for(let n=0;n<45;n++){await key('c','KeyC',67);await wait(60)}await saved();record('continuous-checkpoint-burst',{keys:45});while(Date.now()<end){await focus();await key('m','KeyM',77);await saved();await wait(5000)}await fileCommand(evaluate,until,'查看版本历史…');await until(`document.querySelector('.note-history-dialog')?.textContent.includes('维护结果')||document.querySelector('.note-history-dialog')?.textContent.includes('维护')`);record('automatic-maintenance-window',{sameDocumentMs:65000,native:await evaluate(`__t13.native.filter(e=>e.name==='maintain_note_history').slice(-2)`)});await press('返回编辑','.note-history-dialog');}
     }
   }
   if(!failureDone&&cycle>=1){
     const storage=image.source.replace('mosaicmind-asset://',''),file=path.join(process.env.APPDATA,appId,'assets',storage+'.bin'),hidden=file+'.t13-hidden';
     if(!/^[0-9a-f-]{36}$/.test(storage))throw Error('Storage identity invalid');
     fs.renameSync(file,hidden);try{await open('T13-small');await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);await evaluate(`document.querySelector('.markdown-preview-pane').scrollTop=1e9`);await until(`!![...document.querySelectorAll('button')].find(b=>b.textContent==='重试读取图片')`);record('image-failure');}finally{fs.renameSync(hidden,file)}
     await evaluate(`[...document.querySelectorAll('button')].filter(b=>b.textContent==='重试读取图片').forEach(b=>b.click())`);await until(`!![...document.querySelectorAll('img')].find(n=>n.complete&&n.naturalWidth>0)`);record('image-retry');failureDone=true;
   }
   await memory(++cycle);record('cycle',{cycle});console.log('soak cycle',cycle,'elapsed',Date.now()-started);
   await wait(Math.max(50,20_000-(Date.now()-cycleAt)));
 }
 await probe('late');await open('T13-small');await exportFixed(1);await memory(cycle);
 const result={startedAt:new Date(started).toISOString(),finishedAt:new Date().toISOString(),elapsedMs:Date.now()-started,cycles:cycle,counts,timeline,forcedGC:false};save('soak',result);return result;
}
