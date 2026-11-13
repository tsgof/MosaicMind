import { restorePhase } from './markdown-t11-history-restore.mjs';
import { initialPhase } from './markdown-t11-history-initial.mjs';
// Real Release UI and processes. Only selection results / specified faults are injected.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
import { fileCommand } from './workbench-menu.mjs';
const [output,appId,phaseText,port='19641',pidText]=process.argv.slice(2), phase=Number(phaseText), pid=Number(pidText);
if(!/^com\.mosaicmind\.releasesmoke\.markdown20261018\.t11\.run\d+$/.test(appId)||!Number.isInteger(pid)||!pid)throw Error('Expected exact isolated T11 app/PID');
const wait=ms=>new Promise(r=>setTimeout(r,ms)), readJson=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
let target;for(let i=0;i<150;i++){try{target=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page'&&/^https?:\/\/tauri\.localhost\//.test(t.url));}catch{}if(target)break;await wait(100);}
if(!target)throw Error('T11 Release target unavailable');
const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let sequence=0;const pending=new Map(),checks=[],errors=[],network=[];
socket.onmessage=event=>{const m=JSON.parse(event.data),request=pending.get(m.id);if(request){clearTimeout(request.timer);pending.delete(m.id);m.error?request.reject(Error(JSON.stringify(m.error))):request.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.method==='Network.requestWillBeSent')network.push(m.params.request.url);};
const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},15000);pending.set(id,{timer,resolve,reject});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result?.value;};
const until=async expression=>{for(let i=0;i<250;i++){if(await evaluate(expression))return;await wait(100);}throw Error('Condition timeout: '+expression);};
const check=(name,pass,detail)=>{checks.push({name,passed:!!pass,...(detail===undefined?{}:{detail})});if(!pass)throw Error(name);};
const invoke=(command,args={})=>evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)},${JSON.stringify(args)})`);
const rows=(query,values=[])=>invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query,values});
const execute=(query,values=[])=>invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query,values});
const click=label=>evaluate(`document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`);
const button=async(text,selector='')=>{
  const query=`[...document.querySelectorAll(${JSON.stringify(selector?selector+' button':'button')})].find(n=>n.textContent===${JSON.stringify(text)})`;
  await until(`(()=>{const b=${query};return b&&!b.disabled;})()`);
  return evaluate(`(${query}).click()`);
};
const input=async(selector,text)=>{await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();document.querySelector(${JSON.stringify(selector)}).select?.()`);await call('Input.insertText',{text});};
const editor='document.querySelector(".cm-content").cmTile.root.view', visible=`${editor}.state.doc.toString()`;
const append=async text=>{await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`);await call('Input.insertText',{text});};
const saved=()=>until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
const failed=()=>until(`document.querySelector('.statusbar')?.textContent.includes('保存失败')`);
const checkpoint=()=>until(`document.querySelector('[data-checkpoint-status]')?.dataset.checkpointStatus==='durable'`);
const screenshot=async name=>{const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(shot.data,'base64'));};
const normalize=s=>s.replaceAll('\r\n','\n');
const expectedPath=path.join(output,'expected.json');let expected=fs.existsSync(expectedPath)?readJson(expectedPath):{};
let environment;
const note=async id=>(await rows('SELECT * FROM notes WHERE id=$1',[id]))[0];
const journal=()=>{
  const records=new Map();
  // The native journal directory is created lazily on its first checkpoint.
  if(!fs.existsSync(environment.journalDirectory))return [];
  for(const name of fs.readdirSync(environment.journalDirectory).filter(n=>n.endsWith('.draft'))){const e=readJson(path.join(environment.journalDirectory,name));check('physical checkpoint integrity '+name,e.formatVersion===1&&e.length===Buffer.byteLength(e.payload)&&e.sha256===digest(Buffer.from(e.payload)));const r=JSON.parse(e.payload);if(!records.has(r.sessionId)||records.get(r.sessionId).generation<r.generation)records.set(r.sessionId,r);}
  return [...records.values()];
};
const recovery=async()=>{await evaluate(`[...document.querySelectorAll('.draft-recovery-control button')].find(n=>n.textContent.startsWith('恢复草稿')).click()`);await until(`!!document.querySelector('.draft-recovery-dialog[open]')`);};
const entryButton=(id,text)=>button(text,`[data-recovery-session="${id}"]`);
const rescan=async()=>{await button('重新核对恢复记录','.draft-recovery-dialog');await wait(150);};
const restored=()=>until(`!![...document.querySelectorAll('.draft-recovery-control button')].find(n=>n.textContent==='保存恢复草稿')&&!document.querySelector('dialog[open]')`);
const saveRestored=async()=>{await button('保存恢复草稿','.draft-recovery-control');await saved();};
const openTitle=async title=>{await input('.search-field input',title);await until(`[...document.querySelectorAll('.note-list-item')].some(n=>n.getAttribute('aria-label')===${JSON.stringify(title)})`);await evaluate(`[...document.querySelectorAll('.note-list-item')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(title)}).click()`);await until(`document.querySelector('.title-input')?.value===${JSON.stringify(title)}`);};
const history=async()=>{await fileCommand(evaluate,until,'查看版本历史…');await until(`!!document.querySelector('.note-history-dialog[open]')`);await until(`document.querySelectorAll('[data-history-revision]').length>0`);};
const historySelect=async revision=>{await until(`!!document.querySelector('[data-history-revision="${revision}"]')`);await evaluate(`document.querySelector('[data-history-revision="${revision}"]').click()`);await until(`document.querySelector('.history-detail h3')?.textContent.startsWith('选定 r${revision} ')`);};
const confirmRestore=async revision=>{await historySelect(revision);await button('恢复此版本为新修订…','.note-history-dialog');await until(`!!document.querySelector('[aria-label="确认历史恢复"]')`);await button('确认恢复为新修订','.note-history-dialog');await until(`!document.querySelector('dialog[open]')`);};
const keySave=async()=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:2});};
try{
  await call('Runtime.enable');await call('Network.enable');await call('Page.enable');await until(`!!document.querySelector('.app-shell')`);
  environment=await invoke('draft_recovery_environment');
  const privateRoot=path.join(process.env.APPDATA,appId);
  check('independent native app/PID/database/journal/resource identities verified before test writes',environment.appId===appId&&environment.pid===pid&&await invoke('plugin:app|identifier')===appId&&path.resolve(environment.database).toLowerCase()===path.join(privateRoot,'mosaicmind.db').toLowerCase()&&path.resolve(environment.journalDirectory).toLowerCase()===path.join(privateRoot,'drafts-v1').toLowerCase()&&path.resolve(environment.resourceDirectory).toLowerCase()===path.join(privateRoot,'assets').toLowerCase(),environment);
  check('actual SQLite connection uses isolated physical database',(await rows('PRAGMA database_list')).some(r=>path.resolve(r.file).toLowerCase()===path.resolve(environment.database).toLowerCase()));
  fs.writeFileSync(path.join(output,`phase-${phase}-identity.json`),JSON.stringify({verified:true,...environment},null,2));
  if(phase===1){await initialPhase({ get check(){return check;}, get rows(){return rows;}, get journal(){return journal;}, get output(){return output;}, get readJson(){return readJson;}, get evaluate(){return evaluate;}, get until(){return until;}, get button(){return button;}, get editor(){return editor;}, get click(){return click;}, get saved(){return saved;}, get note(){return note;}, get append(){return append;}, get keySave(){return keySave;}, get wait(){return wait;}, get history(){return history;}, get historySelect(){return historySelect;}, get screenshot(){return screenshot;}, get call(){return call;}, get confirmRestore(){return confirmRestore;}, get failed(){return failed;}, get checkpoint(){return checkpoint;}, get expected(){return expected;}, set expected(value){expected=value;}, get environment(){return environment;}, set environment(value){environment=value;}, get execute(){return execute;} });}else if(phase===2){await restorePhase({ get recovery(){return recovery;}, get until(){return until;}, get expected(){return expected;}, set expected(value){expected=value;}, get check(){return check;}, get evaluate(){return evaluate;}, get screenshot(){return screenshot;}, get execute(){return execute;}, get rescan(){return rescan;}, get note(){return note;}, get entryButton(){return entryButton;}, get restored(){return restored;}, get history(){return history;}, get historySelect(){return historySelect;}, get button(){return button;}, get wait(){return wait;}, get saveRestored(){return saveRestored;}, get rows(){return rows;}, get output(){return output;}, get privateRoot(){return privateRoot;}, get readJson(){return readJson;}, get pid(){return pid;} });}else if(phase===3){
    fs.writeFileSync(path.join(output,'native-history-fault.txt'),'');
    check('new process rolled back the killed multi-table maintenance transaction',isDeepStrictEqual(await rows('SELECT * FROM note_versions ORDER BY revision'),expected.beforeMaintenance.versions)&&isDeepStrictEqual(await rows('SELECT * FROM note_operations ORDER BY operation_id'),expected.beforeMaintenance.receipts)&&isDeepStrictEqual(await rows('SELECT * FROM note_operation_acknowledgements ORDER BY operation_id'),expected.beforeMaintenance.acks)&&isDeepStrictEqual(await rows('SELECT * FROM note_history_state ORDER BY note_id'),expected.beforeMaintenance.states)&&(await rows('SELECT * FROM note_operation_tombstones')).length===0);
    await openTitle(expected.savedAfterRecovery.title);await history();
    await button('执行一批维护','.note-history-dialog');await until(`document.querySelector('.note-history-dialog').textContent.includes('本批删除历史')`);
    expected.afterMaintenance={versions:await rows('SELECT * FROM note_versions ORDER BY revision'),receipts:await rows('SELECT * FROM note_operations ORDER BY operation_id'),tombstones:await rows('SELECT * FROM note_operation_tombstones ORDER BY operation_id')};
    check('UI maintenance deletes old unprotected histories and compacts only durably acknowledged save receipts',expected.afterMaintenance.versions.length<expected.beforeMaintenance.versions.length&&expected.afterMaintenance.tombstones.length>0&&expected.afterMaintenance.receipts.every(r=>JSON.parse(r.request_json).kind!=='save'||!expected.beforeMaintenance.acks.some(a=>a.operation_id===r.operation_id)));
    check('maintenance retains protected pre-restore content',expected.afterMaintenance.versions.some(v=>v.revision===expected.beforeBrowse.revision)&&expected.afterMaintenance.versions.some(v=>v.revision===expected.base.revision));
    const expired=expected.beforeMaintenance.receipts.find(r=>expected.afterMaintenance.tombstones.some(t=>t.operation_id===r.operation_id));
    for(const raw of [expired.request_json,JSON.stringify({...JSON.parse(expired.request_json),title:'changed forbidden'})]){let rejected=false;try{await execute('INSERT INTO note_operations(operation_id,request_json) VALUES($1,$2) ON CONFLICT(operation_id) DO NOTHING',[expired.operation_id,raw]);}catch(e){rejected=String(e).includes('note_operation_expired');}check('expired operation ID rejects original or changed request without executing',rejected);}
    check('maintenance summary wraps without dialog horizontal overflow',await evaluate(`document.querySelector('.note-history-dialog').scrollWidth<=document.querySelector('.note-history-dialog').clientWidth`));
    await screenshot('76-maintenance-retained-range');await call('Emulation.setDeviceMetricsOverride',{width:760,height:560,deviceScaleFactor:1,mobile:false});await screenshot('76b-maintenance-760x560');check('narrow maintenance summary remains inside dialog',await evaluate(`document.querySelector('.note-history-dialog').scrollWidth<=document.querySelector('.note-history-dialog').clientWidth`));await call('Emulation.clearDeviceMetricsOverride');await button('返回编辑','.note-history-dialog');
    await execute(`CREATE TRIGGER t11_copy_failure BEFORE UPDATE ON notes WHEN OLD.id='${expected.id}' BEGIN SELECT RAISE(ABORT,'t11_copy_failure'); END`);await append(' 安全副本待恢复');await failed();await checkpoint();expected.copyRecord=journal().find(r=>r.noteId===expected.id&&r.pending);
    await execute('DROP TRIGGER t11_copy_failure');const prior=await note(expected.id),external={...JSON.parse(prior.content_json),source:JSON.parse(prior.content_json).source+' 外部修改'};
    await execute('UPDATE notes SET content_json=$1,plain_text=$2,revision=revision+1 WHERE id=$3',[JSON.stringify(external),external.source,expected.id]);expected.external=await note(expected.id);await screenshot('77-copy-conflict-before-kill');
  }else if(phase===4){
    await recovery();await until(`document.querySelector('[data-recovery-session="${expected.copyRecord.sessionId}"]')?.dataset.recoveryState==='conflict'`);await entryButton(expected.copyRecord.sessionId,'恢复安全副本');await restored();expected.copyId=expected.copyRecord.sessionId;
    check('UI safe copy stays an unsaved empty database document',JSON.parse((await note(expected.copyId)).content_json).source==='');await saveRestored();expected.savedCopy=await note(expected.copyId);
    await history();await button('执行一批维护','.note-history-dialog');await until(`document.querySelector('.note-history-dialog').textContent.includes('本批删除历史')`);await button('返回编辑','.note-history-dialog');
    await button('阅读预览');await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);await until(`!!document.querySelector('.markdown-preview-pane .managed-resource-image')`);await evaluate(`document.querySelector('.markdown-preview-pane .managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.markdown-preview-pane .managed-resource-image img')?.naturalWidth>0`);
    check('recovery_copy authorization survives maintenance and renders managed resource',isDeepStrictEqual(JSON.parse(expected.savedCopy.content_json),expected.copyRecord.draft.content)&&(await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'")).length===1);
    let unauthorized=false;const unrelated=crypto.randomUUID();try{await invoke('read_document_resource',{noteId:unrelated,id:expected.bindings.find(b=>b.kind==='image').id});}catch{unauthorized=true;}check('maintenance does not widen resource authorization',unauthorized);
    await screenshot('78-safe-copy-after-maintenance');
  }else if(phase===5){
    await openTitle(expected.savedCopy.title);await saved();check('normal close and a new process preserve the full recovered copy',isDeepStrictEqual(JSON.parse((await note(expected.copyId)).content_json),JSON.parse(expected.savedCopy.content_json))&&await evaluate(visible)===normalize(expected.copyRecord.draft.content.source));
    await history();await historySelect(expected.savedCopy.revision);await button('安全预览','.note-history-dialog');await until(`!!document.querySelector('.history-preview .managed-resource-image')`);await evaluate(`document.querySelector('.history-preview .managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.history-preview .managed-resource-image img')?.naturalWidth>0`);check('safe-copy history resources still authorized after normal restart',true);await screenshot('79-normal-restart-history-preview');await button('返回编辑','.note-history-dialog');
    check('original external document never overwritten by safe-copy recovery',(await note(expected.id)).content_json===expected.external.content_json);
    check('no duplicate recovery copies',(await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'")).length===1);
  }
  check('all original managed resource files remain exact',!expected.managed||expected.managed.every(f=>fs.readFileSync(path.join(environment.resourceDirectory,f.name)).toString('hex')===f.hex));
  check('no runtime errors or automatic remote image requests',errors.length===0&&!network.some(url=>url.includes('markdown-t8.invalid')),errors);
  fs.writeFileSync(expectedPath,JSON.stringify(expected,null,2));fs.writeFileSync(path.join(output,`phase-${phase}-results.json`),JSON.stringify({passed:true,checks,pid,appId,errors,driverBoundary:'Actual Release UI creates all document versions and restores. OS picker return values, receipt unreadability, external writer and AGE fixtures are explicitly injected. Runner force-kills exact PIDs including an open native SQLite maintenance transaction, then starts distinct new processes. No reload or direct service restoration.'},null,2));
}catch(error){
  try{await screenshot(`failure-phase-${phase}`);fs.writeFileSync(path.join(output,`phase-${phase}-failure-context.json`),JSON.stringify(await evaluate(`({text:document.body.innerText,dialogs:[...document.querySelectorAll('dialog[open]')].map(n=>n.textContent)})`),null,2));}catch{}
  fs.writeFileSync(path.join(output,`phase-${phase}-results.json`),JSON.stringify({passed:false,checks,errors,error:String(error)},null,2));throw error;
}finally{for(const p of pending.values())clearTimeout(p.timer);socket.close();}
