import { fileCommand } from './workbench-menu.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export async function lifecycleProbe(c){
 const {out,appId,open,editor,evaluate,call,key,until,saved,save,wait}=c;
 await open('T13-100k');
 await evaluate(`(()=>{window.__t13Checkpoint=[];const node=document.querySelector('[data-checkpoint-status]');window.__t13CheckpointObserver=new MutationObserver(()=>__t13Checkpoint.push({time:performance.now(),status:node.dataset.checkpointStatus,text:node.textContent}));__t13CheckpointObserver.observe(node,{attributes:true,childList:true,subtree:true,characterData:true});})()`);
 const first=await evaluate(`performance.now()`),disk=[],latencies=[],started=performance.now();
 await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`);
 for(let n=0;n<65;n++){
  const t=performance.now();await key('k','KeyK',75);await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);latencies.push(performance.now()-t);
  if(n%3===0){
   const files=fs.readdirSync(path.join(process.env.APPDATA,appId,'drafts-v1')).filter(f=>f.endsWith('.draft'));
   for(const file of files){const bytes=fs.readFileSync(path.join(process.env.APPDATA,appId,'drafts-v1',file)),env=JSON.parse(bytes),payload=Buffer.from(env.payload);if(env.length!==payload.length||env.sha256!==crypto.createHash('sha256').update(payload).digest('hex'))throw Error('Physical checkpoint envelope mismatch');const r=JSON.parse(env.payload);disk.push({elapsed:performance.now()-started,key:n,version:r.localVersion,pending:!!r.pending,generation:r.generation,sourceLength:r.draft.content.source.length,sha256:env.sha256});}
  }
  await wait(45);
 }
 await saved();
 const checkpoint=await evaluate(`__t13CheckpointObserver.disconnect();__t13Checkpoint`);
 if(new Set(disk.filter(r=>!r.pending).map(r=>r.version)).size<2)throw Error('Continuous input did not publish multiple physical checkpoints');
 const button=label=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled)`;
 await fileCommand(evaluate,until,'查看版本历史…');await until(`!!(${button('执行一批维护')})`);
 const maintenanceStart=await evaluate(`performance.now()`);await evaluate(`(${button('执行一批维护')}).click()`);await until(`!!(${button('执行一批维护')})&&document.querySelector('.history-list')?.getAttribute('aria-busy')==='false'`);const maintenanceEnd=await evaluate(`performance.now()`);
 const maintenanceText=await evaluate(`document.querySelector('.note-history-dialog').textContent`);if(maintenanceText.includes('维护结果尚未确认'))throw Error('UI maintenance result not confirmed');await evaluate(`(${button('返回编辑')}).click()`);
 const firstEvent=await evaluate(`__t13.samples.filter(s=>s.data==='k').at(-65)?.start`);
 save('lifecycle-probe',{input:'65 individual CDP keys, 45ms pacing plus frame boundary; not IME',setupStart:first,firstEdit:firstEvent,checkpoint,disk,inputHostToFrame:latencies,maintenance:{start:maintenanceStart,end:maintenanceEnd,totalUiMs:maintenanceEnd-maintenanceStart,text:maintenanceText,trigger:'Actual explicit UI batch; 9 automatic 65-second windows are separately recorded in soak.'},instrumentation:'MutationObserver plus read-only physical .draft length/SHA/generation sampling during active input; no changed persistence schedule.'});
}
