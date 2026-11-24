import { retryPhase } from './markdown-t10-recovery-retry.mjs';
import { initialPhase } from './markdown-t10-recovery-initial.mjs';
// Real Release UI and processes. Only selection results / specified faults are injected.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
import { fileCommand } from './workbench-menu.mjs';
const [output,appId,phaseText,port='19620',pidText]=process.argv.slice(2), phase=Number(phaseText), pid=Number(pidText);
if(!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t10\.run\d+$/.test(appId)||!Number.isInteger(pid)||!pid)throw Error('Expected exact isolated T10 app/PID');
const wait=ms=>new Promise(r=>setTimeout(r,ms)), readJson=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
let target;for(let i=0;i<150;i++){try{target=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page'&&/^https?:\/\/tauri\.localhost\//.test(t.url));}catch{}if(target)break;await wait(100);}
if(!target)throw Error('T10 Release target unavailable');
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
const append=async text=>{
  // Explicitly select standard input in this independent synthetic app so crash
  // recovery also exercises the live decoration path. Real IME remains manual.
  if(await evaluate(`!!document.querySelector('.markdown-native-input')`)){
    await click('页面与阅读');await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value='standard';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await until(`!document.querySelector('.markdown-native-input')`);await click('页面与阅读');
  }
  await button('即时编辑');await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});${editor}.focus()`);await call('Input.insertText',{text});
};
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
try{
  await call('Runtime.enable');await call('Network.enable');await call('Page.enable');await until(`!!document.querySelector('.app-shell')`);
  environment=await invoke('draft_recovery_environment');
  check('native app identifier and exact current process verified before test writes',environment.appId===appId&&environment.pid===pid&&await invoke('plugin:app|identifier')===appId,environment);
  const privateRoot=path.join(process.env.APPDATA,appId), expectedDb=path.join(privateRoot,'mosaicmind.db'), expectedJournal=path.join(privateRoot,'drafts-v1');
  check('database and private journal paths are independent exact T10 directories',path.resolve(environment.database).toLowerCase()===expectedDb.toLowerCase()&&path.resolve(environment.journalDirectory).toLowerCase()===expectedJournal.toLowerCase());
  check('SQLite connection points at the verified independent physical database',(await rows('PRAGMA database_list')).some(r=>path.resolve(r.file).toLowerCase()===expectedDb.toLowerCase()));
  fs.writeFileSync(path.join(output,`phase-${phase}-identity.json`),JSON.stringify({verified:true,appId,pid,...environment},null,2));
  if(phase===1){await initialPhase({ get check(){return check;}, get rows(){return rows;}, get journal(){return journal;}, get output(){return output;}, get readJson(){return readJson;}, get evaluate(){return evaluate;}, get until(){return until;}, get button(){return button;}, get note(){return note;}, get editor(){return editor;}, get click(){return click;}, get saved(){return saved;}, get append(){return append;}, get failed(){return failed;}, get checkpoint(){return checkpoint;}, get expected(){return expected;}, set expected(value){expected=value;}, get privateRoot(){return privateRoot;}, get execute(){return execute;}, get screenshot(){return screenshot;} });}else if(phase===2){await retryPhase({ get recovery(){return recovery;}, get until(){return until;}, get expected(){return expected;}, set expected(value){expected=value;}, get check(){return check;}, get evaluate(){return evaluate;}, get rows(){return rows;}, get screenshot(){return screenshot;}, get execute(){return execute;}, get rescan(){return rescan;}, get note(){return note;}, get entryButton(){return entryButton;}, get restored(){return restored;}, get visible(){return visible;}, get normalize(){return normalize;}, get wait(){return wait;}, get call(){return call;}, get saveRestored(){return saveRestored;}, get append(){return append;}, get failed(){return failed;}, get checkpoint(){return checkpoint;}, get journal(){return journal;} });}else if(phase===3){
    await recovery();await until(`document.querySelector('[data-recovery-session="${expected.conflictRecord.sessionId}"]')?.dataset.recoveryState==='conflict'`);
    check('newer DB revision disables current-draft replacement',await evaluate(`![...document.querySelector('[data-recovery-session="${expected.conflictRecord.sessionId}"]').querySelectorAll('button')].some(b=>b.textContent==='恢复为当前草稿')`));
    await entryButton(expected.conflictRecord.sessionId,'恢复安全副本');await restored();
    const copyId=expected.conflictRecord.sessionId, copy=await note(copyId);check('safe copy database body stays empty and original newer content is intact',JSON.parse(copy.content_json).source===''&&(await note(expected.originalId)).content_json===expected.external.content_json);
    check('safe copy opens full unsaved source and exact text format',await evaluate(visible)===normalize(expected.conflictRecord.draft.content.source));
    expected.copyRecord=journal().find(r=>r.noteId===copyId);expected.copyId=copyId;
    check('durable child checkpoint records handoff before recovery is exposed',expected.copyRecord?.supersedes===expected.conflictRecord.sessionId&&expected.copyRecord.pending===null);
    check('safe copy has only legally inherited asset associations',(await rows('SELECT * FROM asset_attachments WHERE note_id=$1',[copyId])).length===2);
    await button('阅读预览');await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
    await until(`!!document.querySelector('.markdown-preview-pane .managed-resource-image')`);await evaluate(`document.querySelector('.markdown-preview-pane .managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.markdown-preview-pane .managed-resource-image img')?.naturalWidth>0`);await screenshot('64-safe-copy-before-force-kill');
  }else if(phase===4){
    await recovery();await until(`!!document.querySelector('[data-recovery-session="${expected.copyRecord.sessionId}"]')`);
    check('repeat startup did not create a second safe copy',(await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'")).length===1);
    await entryButton(expected.copyRecord.sessionId,'恢复为当前草稿');await restored();await saveRestored();
    expected.savedCopy=await note(expected.copyId);check('safe copy explicit save preserves full exact source/BOM/EOL',isDeepStrictEqual(JSON.parse(expected.savedCopy.content_json),expected.conflictRecord.draft.content));
    await recovery();await entryButton(expected.conflictRecord.sessionId,'恢复安全副本');await until(`document.querySelector('.error-banner')?.textContent.includes('已有副本不会重复创建')`);
    check('repeat recovery preserves edited copy and does not create duplicate operation',(await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'")).length===1&&(await note(expected.copyId)).content_json===expected.savedCopy.content_json);
    await button('关闭恢复记录','.draft-recovery-dialog');await click('关闭错误提示');
    await click('新建笔记');await until(`document.querySelector('.title-input')?.value===''`);
    const newId=(await rows("SELECT id FROM notes WHERE title='' ORDER BY rowid DESC"))[0].id;
    await execute(`CREATE TRIGGER t10_new_failure BEFORE UPDATE ON notes WHEN OLD.id='${newId}' BEGIN SELECT RAISE(ABORT,'t10_new_failure'); END`);
    await input('.title-input','T10 未保存新稿 '.padEnd(189,'甲')+'🧩末尾');
    await append('# 未保存新稿 🧩 e\u0301  \n最后一行\n');await failed();await checkpoint();expected.deletedRecord=journal().find(r=>r.noteId===newId);expected.deletedId=newId;
    check('new unsaved document has full checkpoint while database body is empty',JSON.parse((await note(newId)).content_json).source===''&&expected.deletedRecord.draft.content.source==='# 未保存新稿 🧩 e\u0301  \n最后一行\n');
    await execute('DROP TRIGGER t10_new_failure');await execute("UPDATE notes SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1 WHERE id=$1",[newId]);
    await screenshot('65-new-draft-before-deletion-force-kill');
  }else if(phase===5){
    await recovery();await until(`document.querySelector('[data-recovery-session="${expected.deletedRecord.sessionId}"]')?.dataset.recoveryState==='missing'`);
    check('multiple documents remain isolated and deleted original is not revived',await evaluate(`document.querySelectorAll('[data-recovery-session]').length>=2`)&&!!(await note(expected.deletedId)).deleted_at);
    await entryButton(expected.deletedRecord.sessionId,'恢复安全副本');await restored();expected.deletedCopyId=expected.deletedRecord.sessionId;
    check('deleted-document copy is an unsaved LF/Unicode draft',JSON.parse((await note(expected.deletedCopyId)).content_json).source===''&&await evaluate(visible)===expected.deletedRecord.draft.content.source);
    await saveRestored();expected.deletedCopy=await note(expected.deletedCopyId);
    check('native recovery copy title never splits the boundary Emoji surrogate pair',expected.deletedCopy.title===expected.deletedRecord.draft.title.slice(0,189)+'（恢复副本）'&&typeof encodeURIComponent(expected.deletedCopy.title)==='string');
    await screenshot('66-deleted-original-safe-copy');
    check('deleted original stays deleted after explicit copy save',!!(await note(expected.deletedId)).deleted_at);
  }else if(phase===6){
    await openTitle(expected.deletedCopy.title);await saved();
    check('normal close and another actual process preserve recovered LF source exactly',await evaluate(visible)===expected.deletedRecord.draft.content.source&&(await note(expected.deletedCopyId)).content_json===expected.deletedCopy.content_json);
    check('repeated startup has exactly two explicit safe-copy receipts',(await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'")).length===2);
    await openTitle(expected.savedCopy.title);await button('阅读预览');await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);await until(`!!document.querySelector('.markdown-preview-pane .managed-resource-image')`);await evaluate(`document.querySelector('.markdown-preview-pane .managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.markdown-preview-pane .managed-resource-image img')?.naturalWidth>0`);
    check('resource copy remains available after real process restart',await evaluate(visible)===normalize(expected.conflictRecord.draft.content.source));
    let rejected=false;try{await invoke('read_document_resource',{noteId:expected.deletedCopyId,id:expected.bindings.find(b=>b.kind==='image').id});}catch{rejected=true;}check('unrelated recovered document cannot read another note resource',rejected);
    await screenshot('67-normal-restart-managed-copy');
  }
  check('no Release runtime exception',errors.length===0,errors);
  check('no automatic remote image fetch',!network.some(url=>url.includes('markdown-t8.invalid')));
  fs.writeFileSync(expectedPath,JSON.stringify(expected,null,2));
  fs.writeFileSync(path.join(output,`phase-${phase}-results.json`),JSON.stringify({passed:true,checks,errors,pid,appId,driverBoundary:'Actual Release UI import, CodeMirror input, recovery view/current/copy/manual save. Native picker results and documented acknowledgement/SQLite read/write/external-writer faults are injected. Four exact-PID kills and two normal closures are performed by the PowerShell runner. No page reload or direct recovery-service calls.'},null,2));
}catch(error){
  try{await screenshot(`failure-phase-${phase}`);fs.writeFileSync(path.join(output,`phase-${phase}-failure-context.json`),JSON.stringify(await evaluate(`({text:document.body.innerText,dialogs:[...document.querySelectorAll('dialog[open]')].map(n=>n.textContent)})`),null,2));}catch{}
  fs.writeFileSync(path.join(output,`phase-${phase}-results.json`),JSON.stringify({passed:false,checks,errors,error:String(error)},null,2));throw error;
}finally{for(const p of pending.values())clearTimeout(p.timer);socket.close();}
