// Real Drawnix component with synthetic repositories; native persistence is checked separately.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const out = path.resolve('docs/audit/whiteboard-browser-' + Date.now()); fs.mkdirSync(out, { recursive: true });
const require = createRequire(path.resolve(process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/browser-runtime/node_modules', 'runtime.cjs'));
const { chromium } = require('playwright');
fs.writeFileSync(path.join(out, 'entry.tsx'), `import React from 'react';
import {createRoot} from 'react-dom/client';
import {WhiteboardWorkbench} from '/src/whiteboard/Workbench';
import {WhiteboardWorkspace} from '/src/whiteboard/workspace';
import {MemoryWhiteboards} from '/src/test/memoryWhiteboards';
import {WhiteboardHandlers} from '/src/whiteboard/handlers';
import {createWhiteboardTool} from '/src/whiteboard/tool';
import {pngBytes,drawnixExchange,parseDrawnix} from '/src/whiteboard/files';
import {PlaitBoard,Transforms,BoardTransforms} from '@plait/core';
import '/src/styles.css';
const repo=new MemoryWhiteboards(), workspace=new WhiteboardWorkspace(repo), handlers=new WhiteboardHandlers(workspace);
const tool=createWhiteboardTool(workspace,()=>({principalId:'synthetic',generation:'test',projectId:null,objects:'all',actions:['read','draft_read','create','edit','save','delete','import','export']}));
window.acceptance={repo,workspace,handlers,tool,pngBytes,drawnixExchange,parseDrawnix,PlaitBoard,Transforms,BoardTransforms};
createRoot(document.getElementById('root')).render(<WhiteboardWorkbench workspace={workspace} projectId={null} visible/>);`);
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html data-theme="light"><meta charset="utf-8"><link rel="icon" href="data:,"><div id="root"></div><script type="module" src="./entry.tsx"></script><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}</style></html>');
const server = await createServer({ cacheDir: path.join(out, 'vite-cache'), optimizeDeps: { entries: [path.join(out, 'index.html')], include: ['react', 'react-dom/client', 'react/jsx-runtime', '@mosaicmind/drawnix', '@plait/core', '@plait/common', '@plait/draw', '@plait/mind', '@plait-board/react-board', '@plait-board/react-text', 'slate', 'slate-react', 'slate-dom', 'zustand', 'zustand/vanilla', 'zod', '@tauri-apps/api/core'] }, server: { host: '127.0.0.1', port: 19881, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } }); await server.listen();
const executable = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', profile = path.join(out, 'profile');
const child = spawn(executable, ['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'], {windowsHide:true,stdio:'ignore'});
const identity = () => JSON.parse(execFileSync('powershell',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`],{encoding:'utf8'}));
let browser, original; const errors=[], checks=[];
const check=(name,value)=>{checks.push({name,passed:!!value});assert.ok(value,name);};
try {
 original=identity(); assert.equal(path.normalize(original.ExecutablePath).toLowerCase(),path.normalize(executable).toLowerCase()); assert.ok(original.CommandLine.includes(profile)); assert.ok(original.CreationDate);
 fs.writeFileSync(path.join(out,'identity.json'),JSON.stringify(original,null,2));
 const portFile=path.join(profile,'DevToolsActivePort'); for(let n=0;n<150&&!fs.existsSync(portFile);n++)await new Promise(r=>setTimeout(r,100));
 browser=await chromium.connectOverCDP('http://127.0.0.1:'+Number(fs.readFileSync(portFile,'utf8').split('\n')[0]));
 const page=browser.contexts()[0].pages()[0]; await page.setViewportSize({width:1440,height:950});
 page.on('pageerror',e=>errors.push(e.stack??e.message)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 // Test-only instrumentation captures the actual initialized board, without a production editor escape hatch.
 await page.route('**/src/whiteboard/Editor.tsx',async route=>{const response=await route.fetch(),code=await response.text();assert.ok(code.includes('ready(b)'));await route.fulfill({response,body:code.replace('ready(b)','window.acceptance.board = b; ready(b)')});});
 if(process.argv.includes('--negative-control')) await page.route('**/src/whiteboard/workspace.ts',async route=>{const response=await route.fetch(),code=await response.text();const marker='document: fixed,';assert.ok(code.includes(marker));await route.fulfill({response,body:code.replace(marker,'document: { ...fixed, elements: [] },')});});
 if(process.argv.includes('--contrast-negative-control')) await page.route('**/src/whiteboard/editorBridge.ts',async route=>{const response=await route.fetch(),code=await response.text(),marker='withGeometryContrast(board);';assert.ok(code.includes(marker));await route.fulfill({response,body:code.replace(marker,'')});});
 await page.goto('http://127.0.0.1:19881/'+path.relative(process.cwd(),path.join(out,'index.html')).replaceAll('\\','/'));
 await page.getByRole('button',{name:'新建白板',exact:true}).click(); await page.waitForFunction(()=>!!window.acceptance?.board);
 await page.waitForTimeout(800);
 fs.writeFileSync(path.join(out,'initial-dom.json'),JSON.stringify(await page.locator('button').evaluateAll(ns=>ns.map(n=>({text:n.textContent,label:n.getAttribute('aria-label'),title:n.getAttribute('title')}))),null,2));
 await page.screenshot({path:path.join(out,'01-editor.png')});
 check('real Drawnix SVG canvas mounted',await page.locator('.plait-board-container svg').count()>0 || await page.locator('.drawnix svg').count()>3);
 const fixture=await page.evaluate(async()=>{
  const {workspace:w,handlers:h}=window.acceptance;const id=w.get().document.id;
  const a={id:'shape-a',type:'geometry',shape:'rectangle',points:[[100,100],[280,190]],text:{children:[{text:'真实流程节点'}]},fill:'#b8e6d8'};
  h.edit(h.binding(id),[{kind:'add',parentId:null,element:a}]);
  return {id,version:w.get().localVersion};
 });
 await page.waitForTimeout(300); check('host transaction renders real shape text',await page.getByText('真实流程节点',{exact:true}).count()>0);
 check('shape reaches host authoritative document',await page.evaluate(()=>window.acceptance.workspace.get().document.elements.length===1));
 await page.screenshot({path:path.join(out,'02-shape.png')});
 await page.getByRole('button',{name:'撤销',exact:true}).click(); check('one host undo removes shape',await page.evaluate(()=>window.acceptance.workspace.get().document.elements.length===0));
 await page.getByRole('button',{name:'重做',exact:true}).click();
 check('real shape restored by redo',await page.getByText('真实流程节点',{exact:true}).count()>0);
 await page.getByRole('button',{name:'保存 / 核实',exact:true}).click(); await page.waitForFunction(()=>window.acceptance.workspace.get().phase==='saved');
 await page.getByRole('button',{name:'关闭白板',exact:true}).click(); await page.getByRole('button',{name:'未命名白板',exact:true}).click();
 await page.waitForFunction(()=>window.acceptance.workspace.get()?.document.elements.length===1); check('save-close-reopen real data',true);
 await page.waitForTimeout(400);
 const png=await page.evaluate(async()=>Array.from(await window.acceptance.pngBytes(window.acceptance.board)));
 fs.writeFileSync(path.join(out,'export.png'),Buffer.from(png)); check('real PNG signature and generated bytes',png.length>200&&png.slice(0,8).join(',')==='137,80,78,71,13,10,26,10');
 const beforeDrag=await page.evaluate(()=>({points:window.acceptance.workspace.get().document.elements[0].points,undo:window.acceptance.workspace.get().history.length}));
 const textBox=await page.getByText('真实流程节点',{exact:true}).boundingBox();
 await page.mouse.move(textBox.x+15,textBox.y+7);await page.mouse.down();await page.mouse.move(textBox.x+90,textBox.y+50,{steps:8});await page.mouse.up();
 check('real pointer drag moves persisted shape',await page.evaluate(old=>JSON.stringify(window.acceptance.workspace.get().document.elements[0].points)!==JSON.stringify(old),beforeDrag.points));
 check('one pointer gesture one undo',await page.evaluate(n=>window.acceptance.workspace.get().history.length===n+1,beforeDrag.undo));
 await page.getByRole('button',{name:'撤销',exact:true}).click();
 check('drag undo restores exact coordinates',await page.evaluate(old=>JSON.stringify(window.acceptance.workspace.get().document.elements[0].points)===JSON.stringify(old),beforeDrag.points));
 await page.getByRole('button',{name:'画笔 — P',exact:true}).click();
 await page.mouse.move(650,330);await page.mouse.down();for(let n=0;n<20;n++)await page.mouse.move(650+n*6,330+Math.sin(n/3)*25);await page.mouse.up();
 check('real freehand stroke enters validated host data',await page.evaluate(()=>window.acceptance.workspace.get().document.elements.some(e=>e.type==='freehand')));
 await page.getByTitle('思维导图 — M',{exact:true}).click(); await page.mouse.click(550,500); await page.waitForTimeout(300);
 check('toolbar creates real mind root alongside shapes',await page.evaluate(()=>window.acceptance.workspace.get().document.elements.some(e=>e.type==='mindmap'||e.type==='mind')));
 await page.getByText('中心主题',{exact:true}).dblclick();
 const editing=page.locator('[contenteditable="true"]').filter({visible:true});
 await editing.first().waitFor();
 if(await editing.count()) {
  await editing.first().focus();await page.keyboard.press('Control+a');await page.keyboard.insertText('中文主题与真实编辑');await page.waitForTimeout(100);
  await editing.first().evaluate(n=>n.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'中'})));
  check('composition is protected by real editor lifecycle',await page.evaluate(()=>window.acceptance.workspace.get().composing&&window.acceptance.workspace.undo()===false));
  await editing.first().evaluate(n=>n.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'中文'})));
  await page.mouse.click(800,700);await page.waitForTimeout(100);
  check('real text editor updates authoritative topic',await page.evaluate(()=>JSON.stringify(window.acceptance.workspace.get().document.elements).includes('中文主题与真实编辑')));
 }
 const lineBox=await page.getByText('真实流程节点',{exact:true}).boundingBox();
 await page.getByTitle('箭头 — A',{exact:true}).click();
 await page.mouse.move(lineBox.x+lineBox.width+70,lineBox.y+12);await page.mouse.down();await page.mouse.move(lineBox.x+lineBox.width+230,lineBox.y+110,{steps:6});await page.mouse.up();
 check('toolbar creates a real validated connector',await page.evaluate(()=>window.acceptance.workspace.get().document.elements.some(e=>e.type==='arrow-line')));
 await page.locator('.drawnix select').selectOption('dark');await page.waitForTimeout(200);
 check('real theme selection reaches persisted document',await page.evaluate(()=>window.acceptance.workspace.get().document.theme.themeColorMode==='dark'));
 check('dark theme keeps default text readable on an explicit light fill',await page.getByText('真实流程节点',{exact:true}).evaluate(n=>getComputedStyle(n).color==='rgb(32, 32, 32)'));
 await page.evaluate(()=>{const {workspace:w,handlers:h}=window.acceptance;h.edit(h.binding(w.get().document.id),[{kind:'update',elementId:'shape-a',properties:{fill:'#111111'}}]);});
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-slate-string]')].some(n=>n.textContent==='真实流程节点'&&getComputedStyle(n).color==='rgb(255, 255, 255)'));
 check('default text adapts to a dark shape fill',true);
 await page.evaluate(()=>{const {workspace:w,handlers:h}=window.acceptance;h.edit(h.binding(w.get().document.id),[{kind:'update',elementId:'shape-a',properties:{text:{children:[{text:'真实流程节点',color:'#ff0000'}]}}}]);});
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-slate-string]')].some(n=>n.textContent==='真实流程节点'&&getComputedStyle(n).color==='rgb(255, 0, 0)'));
 check('explicit user text color survives contrast adaptation',true);
 await page.evaluate(()=>{window.acceptance.workspace.undo();window.acceptance.workspace.undo();});

 const beforeZoom=await page.evaluate(()=>window.acceptance.workspace.get().document.viewport.zoom);
 await page.getByRole('button',{name:/放大/}).click();await page.waitForTimeout(100);
 check('real zoom updates retained viewport',await page.evaluate(z=>window.acceptance.workspace.get().document.viewport.zoom>z,beforeZoom));
 await page.getByRole('button',{name:'保存 / 核实',exact:true}).click();
 await page.screenshot({path:path.join(out,'04-mixed-dark.png')});
 await page.screenshot({path:path.join(out,'03-drag-freehand.png')});
 fs.writeFileSync(path.join(out,'labels.json'),JSON.stringify(await page.locator('[aria-label],[title]').evaluateAll(ns=>ns.map(n=>({tag:n.tagName,label:n.getAttribute('aria-label'),title:n.getAttribute('title')}))),null,2));
 fs.writeFileSync(path.join(out,'data.json'),JSON.stringify(await page.evaluate(()=>window.acceptance.workspace.get().document),null,2));
 check('no browser runtime errors',errors.length===0);
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({checks,errors,fixture},null,2)); console.log(JSON.stringify({out,checks},null,2));
}catch(error){
 const page=browser?.contexts()[0].pages()[0];fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:String(error.stack??error),checks,errors,state:await page?.evaluate(()=>({body:document.body.innerText,document:window.acceptance?.workspace.get()?.document})).catch(()=>null)},null,2));await page?.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});throw error;
}finally{
 try{const current=identity();if(original&&current.ProcessId===original.ProcessId&&current.ExecutablePath===original.ExecutablePath&&current.CreationDate===original.CreationDate&&current.CommandLine.includes(profile)){if(browser){const s=await browser.contexts()[0].newCDPSession(browser.contexts()[0].pages()[0]);await s.send('Browser.close').catch(()=>{});}else child.kill();}}
 finally{await browser?.close().catch(()=>{});await server.close();}
}
