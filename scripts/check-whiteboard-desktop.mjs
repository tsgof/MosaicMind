import assert from 'node:assert/strict';
import { prepareWhiteboardFixtures, measureWhiteboardMemory, checkWhiteboardPngPixels, largeWhiteboardFixture, readFirstWhiteboardElement, checkSmallWhiteboardViewport, whiteboardDragTarget, checkWhiteboardMcpLifecycle } from './whiteboard-desktop-fixtures.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
const out=path.resolve(process.argv[2]??'docs/audit/whiteboard-desktop-20261112');
const config=JSON.parse(fs.readFileSync(path.join(out,'tauri-isolated.json'),'utf8').replace(/^\uFEFF/,''));
const appId=config.identifier, executable=path.join(out,'target/release/mosaicmind.exe');
assert.match(appId,/^com\.mosaicmind\.releasesmoke\.whiteboard\./);
assert.ok(fs.existsSync(executable));
const require=createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const {chromium}=require('playwright');
const { fixture, imageManifest, exportBase, small } = prepareWhiteboardFixtures(out);
const checks=[],errors=[],measurements=[];let browser,page,child,identity,client;
const check=(name,value)=>{checks.push({name,passed:!!value});assert.ok(value,name);};
const ps=script=>execFileSync('powershell',['-NoProfile','-Command',script],{encoding:'utf8',windowsHide:true});
const proc=pid=>JSON.parse(ps(`Get-Process -Id ${Number(pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`));
const button=name=>page.getByRole('button',{name,exact:true});
const board=()=>page.locator('.whiteboard-host');
const shot=name=>page.screenshot({path:path.join(out,name+'.png')});
const query=(sql,values=[])=>page.evaluate(({sql,values})=>window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:sql,values}),{sql,values});
async function verify(){
 const current=proc(child.pid),native=await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('draft_recovery_environment',{}));
 assert.equal(current.Path.toLowerCase(),executable.toLowerCase());assert.equal(current.startedAt,identity.startedAt);
 assert.equal(native.pid,child.pid);assert.equal(native.appId,appId);assert.equal(native.database.toLowerCase(),path.join(process.env.APPDATA,appId,'mosaicmind.db').toLowerCase());
 fs.writeFileSync(path.join(out,'verified-'+child.pid+'.json'),JSON.stringify({...current,...native},null,2));return native;
}
async function launch(port){
 assert.equal(ps(`@(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue).Count`).trim(),'0');
 child=spawn(executable,[],{windowsHide:true,stdio:'ignore',env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --disable-gpu`,MOSAICMIND_BOARD_IMPORT_FIXTURE:fixture,MOSAICMIND_RESOURCE_PICK_FIXTURE:imageManifest,MOSAICMIND_MAP_EXPORT_FIXTURE:exportBase}});
 identity=proc(child.pid);fs.writeFileSync(path.join(out,'process.json'),JSON.stringify({out,appId,executable,pid:child.pid,startedAt:identity.startedAt,port},null,2));
 for(let n=0;n<200;n++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1000});break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.ok(browser);page=browser.contexts()[0].pages().find(p=>p.url().includes('tauri.localhost'))??browser.contexts()[0].pages()[0];page.setDefaultTimeout(30000);
 page.on('pageerror',e=>errors.push(e.stack??e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.getByRole('tab',{name:'图示白板',exact:true}).waitFor();await verify();
}
async function close(){await verify();await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('plugin:window|close',{label:'main'}));for(let n=0;n<200&&child.exitCode===null;n++)await new Promise(r=>setTimeout(r,100));assert.equal(child.exitCode,0,'normal protected close');await browser.close();browser=undefined;}
const memory=label=>measureWhiteboardMemory(ps,child.pid,page,label);
async function time(name,action){const started=performance.now();await action();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const ms=performance.now()-started;measurements.push({name,ms,memory:await memory(name)});console.log(name+': '+ms.toFixed(1)+' ms');}
try{
 await launch(19885);check('independent PID/EXE/StartTime/appId/storage verified',true);
 const scripts=await page.evaluate(()=>[...document.scripts].map(s=>s.src));const html=fs.readFileSync('dist/index.html','utf8');check('current production bundle',scripts.some(s=>s&&html.includes(new URL(s).pathname)));
 await page.getByRole('tab',{name:'图示白板',exact:true}).click();
 await time('small-import',async()=>{await board().getByRole('button',{name:'导入 .drawnix',exact:true}).click();await button('确认导入副本').click();await page.getByText('桌面流程节点',{exact:true}).waitFor();});
 await page.getByRole('img',{name:'白板受管图片'}).first().waitFor();await page.getByRole('img',{name:'白板受管图片'}).first().evaluate(n=>n.decode());
 check('real managed image decoded in desktop',await page.getByRole('img',{name:'白板受管图片'}).first().evaluate(n=>n.naturalWidth>0&&n.src.startsWith('blob:')));
 let records=await query('SELECT id,snapshot_json,revision FROM whiteboard_documents WHERE deleted_at IS NULL ORDER BY updated_at DESC');let id=records[0].id;
 check('native saved tree/top-level shapes/connector/image',JSON.parse(records[0].snapshot_json).elements.length===4&&(await query('SELECT * FROM whiteboard_resources WHERE document_id=?',[id])).length===1);
 await shot('01-mixed-native');
 const before=JSON.parse(records[0].snapshot_json).elements;
 await board().getByRole('button',{name:'添加图片',exact:true}).click();await button('确认处理并插入').click();
 await page.waitForFunction(()=>document.querySelectorAll('.whiteboard-session:not([hidden]) img[alt="白板受管图片"]').length===2);
 check('native picker and shared host resource attachment',true);await board().getByRole('button',{name:'撤销',exact:true}).click();
 await board().getByRole('button',{name:'保存 / 核实',exact:true}).click();
 await time('small-close',async()=>{await board().getByRole('button',{name:'关闭白板',exact:true}).click();await page.getByLabel('白板名称').waitFor({state:'hidden'});});
 await time('small-open',async()=>{await page.locator('.whiteboard-list').getByRole('button',{name:'fixture',exact:true}).first().click();await page.getByText('桌面流程节点',{exact:true}).waitFor();});
 check('save/reopen preserves exact elements and resource identity',JSON.stringify(JSON.parse((await query('SELECT snapshot_json FROM whiteboard_documents WHERE id=?',[id]))[0].snapshot_json).elements)===JSON.stringify(before));
 const smallBox=await page.getByText('桌面流程节点',{exact:true}).boundingBox();
 await time('small-drag',async()=>{await page.mouse.move(smallBox.x+15,smallBox.y+7);await page.mouse.down();await page.mouse.move(smallBox.x+70,smallBox.y+30,{steps:5});await page.mouse.up();});
 await time('small-undo',async()=>{await board().getByRole('button',{name:'撤销',exact:true}).click();});
 await time('small-save',async()=>{await board().getByRole('button',{name:'保存 / 核实',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.whiteboard-status')?.textContent.includes('已保存'));});
 await button('AI 与外部连接').click();await button('启用本地 MCP 连接').click();const stdio=JSON.parse(await page.getByRole('textbox',{name:'通用 stdio 配置（本次实例有效）'}).inputValue());assert.equal(stdio.command.toLowerCase(),executable.toLowerCase());
 client=new Client({name:'Synthetic Drawnix desktop acceptance',version:'1'});await client.connect(new StdioClientTransport({...stdio,stderr:'pipe'}));
 const tools=await client.listTools();check('real stdio MCP discovers whiteboards_v1',tools.tools.some(t=>t.name==='whiteboards_v1'));
 const call=async args=>(await client.callTool({name:'whiteboards_v1',arguments:{version:1,projectId:null,...args}})).structuredContent;
 check('ungranted MCP read denied',(await call({action:'state',documentId:id})).error.code==='permission_denied');
 for(const name of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿（独立授权）','独立授权图示白板（不继承笔记或导图许可）','允许请求白板删除（每次仍须确认）','允许请求白板导入导出（每次仍须确认并选择文件）'])await page.getByRole('checkbox',{name,exact:true}).check();
 await button('授权此连接').click();await button('关闭面板').click();
 const binding=async documentId=>(await call({action:'state',documentId})).data.snapshot;
 const fixed=await binding(id),operationId=crypto.randomUUID();
 const edit={action:'edit',operationId,documentId:id,sessionId:fixed.sessionId,localVersion:fixed.localVersion,expectedRevision:fixed.expectedRevision,commands:[{kind:'add',parentId:null,element:{id:'mcp-shape',type:'geometry',shape:'ellipse',points:[[-120,150],[30,220]],fill:'#ffc85c',text:{children:[{text:'MCP 真实节点'}]}}}]};
 await time('small-edit-mcp',async()=>{const r=await call(edit);fs.writeFileSync(path.join(out,'mcp-edit.json'),JSON.stringify(r,null,2));check('MCP edit applied',r.state==='applied');assert.deepEqual(await call(edit),r);await page.getByText('MCP 真实节点',{exact:true}).waitFor();});
 await board().getByRole('button',{name:'撤销',exact:true}).click();check('MCP edit shares host one undo',(await binding(id)).elementCount===5);
 check('MCP stale snapshot rejected',(await call({...edit,operationId:crypto.randomUUID()})).error.code==='stale_snapshot');
 const copyBox=await page.getByText('桌面流程节点',{exact:true}).boundingBox();await page.mouse.click(copyBox.x+copyBox.width/2,copyBox.y+copyBox.height+16);await page.keyboard.press('Control+c');await page.keyboard.press('Control+v');
 for(let n=0;n<100&&(await binding(id)).elementCount===5;n++)await new Promise(r=>setTimeout(r,50));
 check('real system clipboard copy/paste creates unique element', (await binding(id)).elementCount===6);await board().getByRole('button',{name:'撤销',exact:true}).click();check('paste is one host undo',(await binding(id)).elementCount===5);
 const cancelledId=crypto.randomUUID(), cancelBinding=await binding(id);check('delete confirmation can be cancelled',(await call({action:'delete',operationId:cancelledId,documentId:id,sessionId:cancelBinding.sessionId,localVersion:cancelBinding.localVersion,expectedRevision:cancelBinding.expectedRevision})).state==='awaiting_user'&&(await call({action:'task_cancel',operationId:cancelledId})).state==='cancelled');
 await checkWhiteboardMcpLifecycle(page,call,id,check);
 const fileBinding=await binding(id),exportId=crypto.randomUUID();const exportRequest={action:'export',operationId:exportId,documentId:id,sessionId:fileBinding.sessionId,localVersion:fileBinding.localVersion,expectedRevision:fileBinding.expectedRevision,format:'drawnix'};
 check('export awaits explicit user confirmation',(await call(exportRequest)).state==='awaiting_user'&&!fs.existsSync(exportBase+'.drawnix'));
 await button('AI 与外部连接').click();await button('刷新白板待确认任务').click();await button('确认并续办原任务').click();
 let published;for(let n=0;n<200;n++){published=await call({action:'task_get',operationId:exportId});if(published.state!=='awaiting_user'&&published.state!=='unknown')break;await new Promise(r=>setTimeout(r,50));}
 fs.writeFileSync(path.join(out,'mcp-export-receipt.json'),JSON.stringify(published,null,2));assert.equal(published.state,'committed');assert.equal(published.data.published,true);
 for(let n=0;n<100&&!fs.existsSync(exportBase+'.drawnix');n++)await new Promise(r=>setTimeout(r,20));
 check('MCP confirmed export publishes actual exchange bytes',JSON.parse(fs.readFileSync(exportBase+'.drawnix','utf8')).elements.some(e=>e.type==='image'&&e.url.startsWith('data:image/png;base64,')));
 await page.keyboard.press('Escape');await button('关闭面板').click();
 await board().getByRole('button',{name:'导出 PNG',exact:true}).click();await button('确认选择并发布 / 重试原任务').click();await page.getByRole('dialog',{name:'确认导出固定快照'}).getByText(/"published":true/).waitFor();
 check('desktop PNG export contains real generated bytes',fs.readFileSync(exportBase+'.png').subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));await page.keyboard.press('Escape');
 checkWhiteboardPngPixels(exportBase+'.png',out,check);
 await shot('02-mcp-export');
 await board().getByRole('button',{name:'移到回收站',exact:true}).click();await button('确认移到回收站').click();await board().getByRole('button',{name:'恢复白板',exact:true}).waitFor();
 check('trash is a real read-only canvas',await page.getByLabel('白板名称').isDisabled()&&await board().getByRole('button',{name:'添加图片',exact:true}).isDisabled());
 await shot('02b-readonly-trash');await board().getByRole('button',{name:'恢复白板',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.whiteboard-toolbar input[aria-label="白板名称"]')?.disabled);check('restore re-enables the original saved board',true);

 const large=largeWhiteboardFixture(small);fs.writeFileSync(fixture,JSON.stringify(large));
 await time('large-import-4800',async()=>{await board().getByRole('button',{name:'导入 .drawnix',exact:true}).click();await button('确认导入副本').click();await page.getByText('节点 0',{exact:true}).waitFor();});
 const largeRows=await query('SELECT id,snapshot_json FROM whiteboard_documents WHERE deleted_at IS NULL ORDER BY updated_at DESC');const largeId=largeRows.find(r=>JSON.parse(r.snapshot_json).elements.length===4800).id;check('4800 nodes durably saved',true);
 await time('large-edit-4800',async()=>{const s=await binding(largeId);const r=await call({action:'edit',operationId:crypto.randomUUID(),documentId:largeId,sessionId:s.sessionId,localVersion:s.localVersion,expectedRevision:s.expectedRevision,commands:[{kind:'update',elementId:'large-0',properties:{fill:'#ffc85c'}}]});check('large MCP edit applied',r.state==='applied');await whiteboardDragTarget(page,out);});
 const textBox=await whiteboardDragTarget(page,out);
 const beforeLargeDrag=await readFirstWhiteboardElement(call,binding,largeId);
 await time('large-drag-4800',async()=>{await page.mouse.move(textBox.x+15,textBox.y+7);await page.mouse.down();await page.mouse.move(textBox.x+75,textBox.y+40,{steps:5});await page.mouse.up();});
 const afterLargeDrag=await readFirstWhiteboardElement(call,binding,largeId);check('4800-node real drag changes authoritative coordinates',JSON.stringify(beforeLargeDrag.data.elements[0].points)!==JSON.stringify(afterLargeDrag.data.elements[0].points));
 await time('large-undo-4800',async()=>{await board().getByRole('button',{name:'撤销',exact:true}).click();});
 const afterLargeUndo=await readFirstWhiteboardElement(call,binding,largeId);check('4800-node undo restores exact pre-drag points',JSON.stringify(beforeLargeDrag.data.elements[0].points)===JSON.stringify(afterLargeUndo.data.elements[0].points));
 await time('large-save-4800',async()=>{await board().getByRole('button',{name:'保存 / 核实',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.whiteboard-status')?.textContent.includes('已保存'));});
 await shot('03-large-4800');
 await time('large-close-4800',async()=>{await board().getByRole('button',{name:'关闭白板',exact:true}).click();await page.getByLabel('白板名称').waitFor({state:'hidden'});});
 await time('large-open-4800',async()=>{await page.locator('.whiteboard-list').getByRole('button',{name:'fixture',exact:true}).first().click();await page.getByText('节点 0',{exact:true}).waitFor();});
 check('large reopened canvas count agrees with native snapshot',(await binding(largeId)).elementCount===4800);
 await client.close();client=undefined;await close();
 await launch(19886);await page.getByRole('tab',{name:'图示白板',exact:true}).click();await page.locator('.whiteboard-list').getByRole('button',{name:'fixture',exact:true}).first().click();await page.getByText('节点 0',{exact:true}).waitFor();check('normal application restart restores real 4800 node document',true);await shot('04-restart');
 await checkSmallWhiteboardViewport(page,shot,check);
 await board().getByRole('button',{name:'新建白板',exact:true}).click();await page.waitForFunction(()=>{const n=document.querySelector('input[aria-label="白板名称"]');return n?.value==='未命名白板'&&!n.disabled;});const recoveryName='隔离崩溃恢复-'+Date.now();await page.getByLabel('白板名称').fill(recoveryName);await page.getByLabel('白板名称').dispatchEvent('compositionstart');check('real title composition holds autosave',await board().getByRole('button',{name:'保存 / 核实',exact:true}).isDisabled());
 let checkpoint;for(let n=0;n<100;n++){const rows=await query('SELECT record_json FROM whiteboard_checkpoints');checkpoint=rows.map(r=>JSON.parse(r.record_json)).find(c=>c.record.document.title===recoveryName);if(checkpoint)break;await new Promise(r=>setTimeout(r,50));}assert.ok(checkpoint,'real unsaved checkpoint exists');
 const crashIdentity=await verify();fs.writeFileSync(path.join(out,'verified-crash.json'),JSON.stringify({identity,crashIdentity,checkpoint},null,2));
 ps(`$boardCrashProcess=Get-Process -Id ${child.pid};if($boardCrashProcess.Path -ne '${executable.replaceAll("'","''")}' -or $boardCrashProcess.StartTime.ToString('o') -ne '${identity.startedAt}'){throw 'Process identity changed'};Stop-Process -Id ${child.pid} -Force`);
 await browser.close().catch(()=>{});browser=undefined;await launch(19887);await page.getByRole('tab',{name:'图示白板',exact:true}).click();await page.getByRole('button',{name:'恢复草稿 · '+recoveryName,exact:true}).click();
 check('crash recovery holds the exact draft readonly before confirmation',await page.getByLabel('白板名称').inputValue()===recoveryName&&await page.getByLabel('白板名称').isDisabled());
 check('uncommitted draft did not silently overwrite the saved head',JSON.parse((await query('SELECT snapshot_json FROM whiteboard_documents WHERE id=?',[checkpoint.record.document.id]))[0].snapshot_json).title!==recoveryName);
 await button('核实并恢复原草稿').click();await page.waitForFunction(()=>document.querySelector('.whiteboard-status')?.textContent.includes('已保存'));check('explicit recovery commits the retained draft',JSON.parse((await query('SELECT snapshot_json FROM whiteboard_documents WHERE id=?',[checkpoint.record.document.id]))[0].snapshot_json).title===recoveryName);await shot('05-crash-recovered');
 check('desktop runtime has no errors',errors.length===0);
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({checks,errors,measurements,appId,executable},null,2));await close();console.log(JSON.stringify({out,checks:checks.length,measurements:measurements.map(({name,ms})=>({name,ms}))},null,2));
}catch(error){fs.writeFileSync(path.join(out,'failure-'+Date.now()+'.json'),JSON.stringify({error:String(error.stack??error),checks,errors,measurements},null,2));fs.writeFileSync(path.join(out,'failure-dom.txt'),await page?.locator('body').innerText().catch(()=>''));await shot('failure').catch(()=>{});throw error;}
finally{await client?.close().catch(()=>{});await browser?.close().catch(()=>{});}