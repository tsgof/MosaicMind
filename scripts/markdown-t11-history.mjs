// Real Release UI and processes. Only selection results / specified faults are injected.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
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
  for(const name of fs.readdirSync(environment.journalDirectory).filter(n=>n.endsWith('.draft'))){const e=readJson(path.join(environment.journalDirectory,name));check('physical checkpoint integrity '+name,e.formatVersion===1&&e.length===Buffer.byteLength(e.payload)&&e.sha256===digest(Buffer.from(e.payload)));const r=JSON.parse(e.payload);if(!records.has(r.sessionId)||records.get(r.sessionId).generation<r.generation)records.set(r.sessionId,r);}
  return [...records.values()];
};
const recovery=async()=>{await evaluate(`[...document.querySelectorAll('.draft-recovery-control button')].find(n=>n.textContent.startsWith('恢复草稿')).click()`);await until(`!!document.querySelector('.draft-recovery-dialog[open]')`);};
const entryButton=(id,text)=>button(text,`[data-recovery-session="${id}"]`);
const rescan=async()=>{await button('重新核对恢复记录','.draft-recovery-dialog');await wait(150);};
const restored=()=>until(`!![...document.querySelectorAll('.draft-recovery-control button')].find(n=>n.textContent==='保存恢复草稿')&&!document.querySelector('dialog[open]')`);
const saveRestored=async()=>{await button('保存恢复草稿','.draft-recovery-control');await saved();};
const openTitle=async title=>{await input('.search-field input',title);await until(`[...document.querySelectorAll('.note-list-item')].some(n=>n.getAttribute('aria-label')===${JSON.stringify(title)})`);await evaluate(`[...document.querySelectorAll('.note-list-item')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(title)}).click()`);await until(`document.querySelector('.title-input')?.value===${JSON.stringify(title)}`);};
const history=async()=>{await button('历史版本');await until(`!!document.querySelector('.note-history-dialog[open]')`);await until(`document.querySelectorAll('[data-history-revision]').length>0`);};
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
  if(phase===1){
    check('fresh database and private journal are empty',(await rows('SELECT id FROM notes')).length===0&&journal().length===0);
    prepareResourceFixtures(output);const fixture=readJson(path.join(output,'resource-fixtures.json'));
    fs.writeFileSync(path.join(output,'native-selection.json'),JSON.stringify([fixture.document]));
    const resourceFiles=[fixture.files.find(f=>f.relative.endsWith('.png')),fixture.files.find(f=>f.relative.endsWith('.txt'))];
    fs.writeFileSync(path.join(output,'native-resource-selection.json'),JSON.stringify(resourceFiles.map(f=>f.filename)));
    await click('导入 Markdown 文档');await until(`!!document.querySelector('.markdown-import-dialog[open]')`);await button('确认导入','.markdown-import-dialog');await until(`!!document.querySelector('.markdown-import-results li button')`);
    const id=await evaluate(`document.querySelector('.markdown-import-results li small:last-of-type').textContent.replace('文档 ID：','')`);
    await evaluate(`document.querySelector('.markdown-import-results li button').click()`);await until(`!!document.querySelector('.cm-content')&&!document.querySelector('dialog[open]')`);
    await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}})`);
    await click('插入当前文档资源');await until(`!!document.querySelector('.resource-dialog[open]')`);await button('确认准备资源','.resource-dialog');await until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===2`);
    await button('插入就绪项到当前光标','.resource-dialog');await until(`!document.querySelector('dialog[open]')`);await click('查看资源任务');await until(`!!document.querySelector('.resource-dialog[open]')`);await button('关闭资源结果','.resource-dialog');await until(`!document.querySelector('dialog[open]')`);await saved();
    const base=await note(id),bindings=await rows('SELECT * FROM document_resource_operations WHERE note_id=$1 ORDER BY id',[id]);
    check('UI imported exact BOM/body-FEFF/CRLF and inserted real managed resources',JSON.parse(base.content_json).source.startsWith('\ufeff')&&JSON.parse(base.content_json).textFormat.bom&&bindings.length===2);
    for(let i=1;i<=44;i++){
      const before=await note(id);await append(`  修订 ${i} 🧩 e\u0301`);await keySave();await until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
      for(let attempt=0;attempt<100&&(await note(id)).revision===before.revision;attempt++)await wait(50);
      const after=await note(id);check(`real UI edit ${i} creates one monotonic revision`,after.revision===before.revision+1);
    }
    const beforeBrowse=await note(id),versionCount=(await rows('SELECT count(*) AS n FROM note_versions WHERE note_id=$1',[id]))[0].n;
    await evaluate(`window.__historyEditor=${editor};window.__historySelection=${editor}.state.selection.toJSON();`);
    await history();check('first history page is bounded to 20 metadata items',await evaluate(`document.querySelectorAll('[data-history-revision]').length===20`));
    await button('加载下一页历史','.note-history-dialog');await until(`document.querySelectorAll('[data-history-revision]').length===40`);
    await button('加载下一页历史','.note-history-dialog');await until(`document.querySelectorAll('[data-history-revision]').length===${versionCount}`);
    await historySelect(base.revision);await button('与当前已保存比较','.note-history-dialog');await until(`!!document.querySelector('[aria-label="精确源码差异"]')`);const diffText=await evaluate(`document.querySelector('.history-detail').textContent`);check('diff explicitly names saved comparison snapshot',diffText.includes('比较对象：当前已保存')&&diffText.includes(String.fromCharCode(92)+'r'+String.fromCharCode(92)+'n'));
    await button('安全预览','.note-history-dialog');await until(`!!document.querySelector('.history-preview .markdown-preview-body')`);await until(`!!document.querySelector('.history-preview .managed-resource-image')`);await evaluate(`document.querySelector('.history-preview .managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.history-preview .managed-resource-image img')?.naturalWidth>0`);
    check('history preview loads authorized original resources and does not execute HTML',await evaluate(`!document.querySelector('.history-preview script,.history-preview iframe')`));
    await screenshot('70-history-managed-preview');
    await button('历史源码','.note-history-dialog');await until(`!!document.querySelector('[aria-label="历史原始源码"]')`);await evaluate(`document.querySelector('.history-detail details').open=true`);const notationText=await evaluate(`document.querySelector('.history-detail').textContent`);check('history exact notation preserves body FEFF, CRLF and BOM metadata',notationText.includes(String.fromCharCode(92)+'uFEFF')&&notationText.includes('BOM true')&&notationText.includes(String.fromCharCode(92)+'r'+String.fromCharCode(92)+'n'));
    check('viewing/preview/diff do not write a revision',beforeBrowse.content_json===(await note(id)).content_json&&(await note(id)).revision===beforeBrowse.revision);
    check('history browsing preserves the same editor and exact selection',await evaluate(`window.__historyEditor===${editor}&&JSON.stringify(window.__historySelection)===JSON.stringify(${editor}.state.selection.toJSON())`));
    await call('Emulation.setDeviceMetricsOverride',{width:760,height:560,deviceScaleFactor:1,mobile:false});await screenshot('71-history-dark-760x560');
    check('narrow history dialog has no page or dialog horizontal overflow',await evaluate(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.note-history-dialog').scrollWidth<=document.querySelector('.note-history-dialog').clientWidth`));
    await evaluate(`document.documentElement.dataset.theme='light'`);await screenshot('72-history-light-760x560');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});check('history keyboard focus remains inside dialog',await evaluate(`document.querySelector('.note-history-dialog').contains(document.activeElement)`));await call('Emulation.clearDeviceMetricsOverride');
    await confirmRestore(base.revision);await saved();const restoredNote=await note(id);check('confirmed UI restoration creates a new revision with exact selected body and title',restoredNote.revision===beforeBrowse.revision+1&&isDeepStrictEqual(JSON.parse(restoredNote.content_json),JSON.parse(base.content_json))&&restoredNote.title===base.title);
    const protectedRows=await rows('SELECT revision FROM note_versions WHERE note_id=$1 AND protected_until IS NOT NULL',[id]);check('pre/target/result versions have durable protection',protectedRows.some(r=>r.revision===beforeBrowse.revision)&&protectedRows.some(r=>r.revision===base.revision)&&protectedRows.some(r=>r.revision===restoredNote.revision));
    fs.writeFileSync(path.join(output,'native-draft-fault.txt'),'after-body-commit');
    await history();await historySelect(beforeBrowse.revision);await confirmRestore(beforeBrowse.revision);await failed();
    const committed=await note(id);await append(' 更晚可见草稿 🧩 e\u0301');await checkpoint();await failed();
    const originalPending=journal().find(r=>r.noteId===id&&r.pending?.historyRestore)?.pending;
    await button('重试','.error-banner');await wait(250);await failed();
    const record=journal().find(r=>r.noteId===id&&r.pending?.historyRestore);
    check('same-process UI retry of the fixed restore returns no duplicate revision while a newer draft remains visible',(await note(id)).revision===committed.revision&&record?.pending?.operationId===originalPending?.operationId&&isDeepStrictEqual(record.pending,originalPending));
    check('lost restore response keeps exact selected intent apart from newer visible draft',committed.revision===restoredNote.revision+1&&record&&record.pending.historyRestore.revision===beforeBrowse.revision&&record.draft.content.source!==record.pending.draft.content.source);
    expected={id,base,beforeBrowse,restoredNote,committed,record,bindings,managed:fs.readdirSync(environment.resourceDirectory).map(name=>({name,hex:fs.readFileSync(path.join(environment.resourceDirectory,name)).toString('hex')}))};
    await execute('ALTER TABLE note_operations RENAME TO t11_held_operations');fs.writeFileSync(path.join(output,'native-draft-fault.txt'),'');await screenshot('73-before-lost-response-kill');
  }else if(phase===2){
    await recovery();await until(`document.querySelector('[data-recovery-session="${expected.record.sessionId}"]')?.dataset.recoveryState==='unknown'`);
    check('new process retains unknown result while receipt table is unreadable',await evaluate(`document.querySelector('.draft-recovery-dialog').textContent.includes('提交结果待确认')`));await screenshot('74-unknown-after-real-restart');
    await execute('ALTER TABLE t11_held_operations RENAME TO note_operations');await rescan();await until(`document.querySelector('[data-recovery-session="${expected.record.sessionId}"]')?.dataset.recoveryState==='ready'`);
    check('restart reconciles original restore receipt without duplicate revision',(await note(expected.id)).revision===expected.committed.revision);
    await entryButton(expected.record.sessionId,'恢复为当前草稿');await restored();await history();await historySelect(expected.committed.revision);await button('与可见草稿比较','.note-history-dialog');await until(`!!document.querySelector('[aria-label="精确源码差异"]')`);
    check('recoveryHold permits history/diff but disables restoring over the draft',await evaluate(`document.querySelector('.history-detail').textContent.includes('可见草稿')&&[...document.querySelectorAll('.history-detail button')].find(b=>b.textContent==='恢复此版本为新修订…').disabled`));
    await button('执行一批维护','.note-history-dialog');await until(`document.querySelector('.note-history-dialog').textContent.includes('本批删除历史')`);await wait(1000);
    check('history and maintenance do not auto-save a recoveryHold draft',(await note(expected.id)).revision===expected.committed.revision);
    await button('返回编辑','.note-history-dialog');await saveRestored();expected.savedAfterRecovery=await note(expected.id);check('explicit save preserves the newer visible draft',isDeepStrictEqual(JSON.parse(expected.savedAfterRecovery.content_json),expected.record.draft.content));
    // Explicit AGE fixtures only, all bodies/revisions were generated above through real UI.
    await execute("UPDATE note_versions SET created_at='2026-01-01T01:00:00Z' WHERE note_id=$1",[expected.id]);await execute("UPDATE note_operation_acknowledgements SET acknowledged_at='2026-01-01T00:00:00Z'");
    expected.beforeMaintenance={versions:await rows('SELECT * FROM note_versions ORDER BY revision'),receipts:await rows('SELECT * FROM note_operations ORDER BY operation_id'),acks:await rows('SELECT * FROM note_operation_acknowledgements ORDER BY operation_id'),states:await rows('SELECT * FROM note_history_state ORDER BY note_id')};
    fs.writeFileSync(path.join(output,'native-history-fault.txt'),'hold-before-commit');await history();await button('执行一批维护','.note-history-dialog');
    for(let i=0;i<150&&!fs.existsSync(path.join(privateRoot,'history-maintenance-test-ready'));i++)await wait(100);
    const marker=readJson(path.join(privateRoot,'history-maintenance-test-ready'));check('real native maintenance transaction reached deletes/compaction before forced termination',marker.pid===pid&&marker.deleted>0&&marker.compacted>0,marker);
    check('UI truthfully reports native maintenance still in progress',await evaluate(`document.querySelector('.note-history-dialog').textContent.includes('维护中…')`));await screenshot('75-uncommitted-maintenance-before-kill');
  }else if(phase===3){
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
    await until(`!!document.querySelector('.managed-resource-image')`);await evaluate(`document.querySelector('.managed-resource-image').scrollIntoView({block:'center'})`);await until(`document.querySelector('.managed-resource-image img')?.naturalWidth>0`);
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
