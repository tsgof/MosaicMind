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
    await click('编辑外观');await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value='standard';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await until(`!document.querySelector('.markdown-native-input')`);await click('编辑外观');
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
  if(phase===1){
    check('fresh T10 database has no documents',(await rows('SELECT id FROM notes')).length===0);
    check('fresh T10 private journal has no checkpoints',journal().length===0);
    prepareResourceFixtures(output);const fixture=readJson(path.join(output,'resource-fixtures.json'));
    fs.writeFileSync(path.join(output,'native-selection.json'),JSON.stringify([fixture.document]));
    const resourceFiles=[fixture.files.find(f=>f.relative.endsWith('.png')),fixture.files.find(f=>f.relative.endsWith('.txt'))];
    fs.writeFileSync(path.join(output,'native-resource-selection.json'),JSON.stringify(resourceFiles.map(f=>f.filename)));
    await fileCommand(evaluate,until,'Markdown 文档…','从磁盘导入');await until(`!!document.querySelector('.markdown-import-dialog[open]')`);await button('确认导入','.markdown-import-dialog');await until(`!!document.querySelector('.markdown-import-results li button')`);
    const id=await evaluate(`document.querySelector('.markdown-import-results li small:last-of-type').textContent.replace('文档 ID：','')`);
    await evaluate(`document.querySelector('.markdown-import-results li button').click()`);await until(`!!document.querySelector('.cm-content')&&!document.querySelector('dialog[open]')`);
    check('real UI import retains BOM, body FEFF, CRLF and full source',JSON.stringify(JSON.parse((await note(id)).content_json))===JSON.stringify({format:'markdown',schemaVersion:1,source:fixture.source,textFormat:fixture.textFormat}));
    await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}})`);
    await click('插入当前文档资源');await until(`!!document.querySelector('.resource-dialog[open]')`);await button('确认准备资源','.resource-dialog');await until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===2`);
    await button('插入就绪项到当前光标','.resource-dialog');await until(`!document.querySelector('dialog[open]')`);await click('查看资源任务');await until(`!!document.querySelector('.resource-dialog[open]')`);await button('关闭资源结果','.resource-dialog');await until(`!document.querySelector('dialog[open]')`);await saved();
    const base=await note(id), bindings=await rows('SELECT * FROM document_resource_operations WHERE note_id=$1 ORDER BY id',[id]);
    check('real UI resource insertion created two legal mappings and saved references',bindings.length===2&&bindings.every(b=>JSON.parse(base.content_json).source.includes('mosaicmind-resource:'+b.id)));
    fs.writeFileSync(path.join(output,'native-draft-fault.txt'),'after-body-commit');
    const firstSuffix=' 正文已提交但响应丢失 🧩';await append(firstSuffix);await failed();
    const committed=await note(id);check('injected acknowledgement loss occurs after real SQLite commit',committed.revision===base.revision+1);
    const secondSuffix=' 更晚可见草稿 e\u0301';await append(secondSuffix);await checkpoint();await failed();
    const record=journal().find(r=>r.noteId===id);
    check('durable record separates older fixed intent and latest visible draft',record.pending&&record.pending.draft.content.source===JSON.parse(committed.content_json).source&&record.draft.content.source===JSON.parse(base.content_json).source+firstSuffix+secondSuffix&&record.localVersion>record.pending.version);
    check('retry under lost-response fault did not add duplicate revision',(await note(id)).revision===committed.revision);
    expected={originalId:id,base,committed,record,latest:record.draft,bindings,resourceFiles,assets:await rows('SELECT * FROM asset_records ORDER BY id'),managed:fs.readdirSync(path.join(privateRoot,'assets')).map(name=>({name,hex:fs.readFileSync(path.join(privateRoot,'assets',name)).toString('hex')}))};
    // Explicit read-unavailability fixture, after UI-created data. No service/SQL body seeds.
    await execute('ALTER TABLE note_operations RENAME TO t10_held_operations');
    fs.writeFileSync(path.join(output,'native-draft-fault.txt'),'');await screenshot('60-before-first-force-kill');
  }else if(phase===2){
    await recovery();await until(`document.querySelector('[data-recovery-session="${expected.record.sessionId}"]')?.dataset.recoveryState==='unknown'`);
    check('fresh process keeps unreadable original receipt uncertain',await evaluate(`(()=>{const e=document.querySelector('[data-recovery-session="${expected.record.sessionId}"]');return e.textContent.includes('待确认')&&![...e.querySelectorAll('button')].some(b=>b.textContent.startsWith('恢复')||b.textContent.startsWith('核实并重试'));})()`));
    check('original committed receipt remains exactly once in physical held table',(await rows('SELECT operation_id FROM t10_held_operations WHERE operation_id=$1',[expected.record.pending.operationId])).length===1);
    await screenshot('61-unknown-receipt-after-crash');await execute('ALTER TABLE t10_held_operations RENAME TO note_operations');await rescan();
    await until(`document.querySelector('[data-recovery-session="${expected.record.sessionId}"]')?.dataset.recoveryState==='ready'`);
    check('startup reconciliation did not repeat the committed revision',(await note(expected.originalId)).revision===expected.committed.revision);
    await entryButton(expected.record.sessionId,'查看检查点正文');check('recovery preview shows complete latest draft',await evaluate(`document.querySelector('.recovery-source').textContent`)===expected.latest.content.source);
    await entryButton(expected.record.sessionId,'恢复为当前草稿');await restored();
    check('real UI restores latest source to editor',await evaluate(visible)===normalize(expected.latest.content.source));await wait(1300);
    check('restored draft remains unsaved until explicit UI action',(await note(expected.originalId)).revision===expected.committed.revision);
    check('restored draft status never promises automatic body saving',await evaluate(`!document.querySelector('.statusbar').textContent.includes('等待自动保存')&&document.querySelector('.statusbar').textContent.includes('恢复草稿尚未保存')`));
    await screenshot('62-current-draft-hold');
    await call('Emulation.setDeviceMetricsOverride',{width:760,height:560,deviceScaleFactor:1,mobile:false});
    check('760x560 recovery controls fit in the viewport',await evaluate(`(()=>{const buttons=[...document.querySelectorAll('.draft-recovery-control button')];return document.documentElement.scrollWidth<=innerWidth&&buttons.every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;});})()`));
    await screenshot('62-current-draft-hold-760x560');await call('Emulation.clearDeviceMetricsOverride');await saveRestored();
    check('explicit recovered save adds exactly one new revision',(await note(expected.originalId)).revision===expected.committed.revision+1&&(await rows('SELECT operation_id FROM note_operations WHERE operation_id=$1',[expected.record.pending.operationId])).length===1);
    await execute(`CREATE TRIGGER t10_conflict_failure BEFORE UPDATE ON notes WHEN OLD.id='${expected.originalId}' BEGIN SELECT RAISE(ABORT,'t10_conflict_failure'); END`);
    await append(' 冲突前的恢复草稿');await failed();await checkpoint();expected.conflictRecord=journal().find(r=>r.noteId===expected.originalId);
    await execute('DROP TRIGGER t10_conflict_failure');
    const prior=await note(expected.originalId), external={...JSON.parse(prior.content_json),source:'\ufeff# 外部较新版本\r\n'};
    await execute('UPDATE notes SET content_json=$1,plain_text=$2,title=$3,revision=revision+1 WHERE id=$4',[JSON.stringify(external),external.source,'外部较新版本',expected.originalId]);
    expected.external=await note(expected.originalId);await screenshot('63-before-conflict-force-kill');
  }else if(phase===3){
    await recovery();await until(`document.querySelector('[data-recovery-session="${expected.conflictRecord.sessionId}"]')?.dataset.recoveryState==='conflict'`);
    check('newer DB revision disables current-draft replacement',await evaluate(`![...document.querySelector('[data-recovery-session="${expected.conflictRecord.sessionId}"]').querySelectorAll('button')].some(b=>b.textContent==='恢复为当前草稿')`));
    await entryButton(expected.conflictRecord.sessionId,'恢复安全副本');await restored();
    const copyId=expected.conflictRecord.sessionId, copy=await note(copyId);check('safe copy database body stays empty and original newer content is intact',JSON.parse(copy.content_json).source===''&&(await note(expected.originalId)).content_json===expected.external.content_json);
    check('safe copy opens full unsaved source and exact text format',await evaluate(visible)===normalize(expected.conflictRecord.draft.content.source));
    expected.copyRecord=journal().find(r=>r.noteId===copyId);expected.copyId=copyId;
    check('durable child checkpoint records handoff before recovery is exposed',expected.copyRecord?.supersedes===expected.conflictRecord.sessionId&&expected.copyRecord.pending===null);
    check('safe copy has only legally inherited asset associations',(await rows('SELECT * FROM asset_attachments WHERE note_id=$1',[copyId])).length===2);
    await until(`!!document.querySelector('.managed-resource-image')`);await evaluate(`document.querySelector('.managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.managed-resource-image')?.querySelector('img')?.naturalWidth>0`);await screenshot('64-safe-copy-before-force-kill');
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
    await openTitle(expected.savedCopy.title);await until(`!!document.querySelector('.managed-resource-image')`);await evaluate(`document.querySelector('.managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.managed-resource-image')?.querySelector('img')?.naturalWidth>0`);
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
