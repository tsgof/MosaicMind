import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
export function prepareWhiteboardFixtures(out) {
 const config=JSON.parse(fs.readFileSync(path.join(out,'tauri-isolated.json'),'utf8').replace(/^\uFEFF/,''));
 if(fs.existsSync(path.join(process.env.APPDATA,config.identifier,'mosaicmind.db')))throw Error('Use a fresh isolated appId for each acceptance run; prior synthetic recovery drafts are preserved.');
const fixture=path.join(out,'fixture.drawnix'), imageManifest=path.join(out,'images.json'), exportBase=path.join(out,'published-'+Date.now());
const resourceFixture=path.join(out,'synthetic-image.png');
execFileSync('python',['-X','utf8','-c',"from PIL import Image,ImageDraw; import sys; im=Image.new('RGB',(226,144),'#ed21c8'); d=ImageDraw.Draw(im); d.rectangle((25,25,200,115),fill='#136fa1'); im.save(sys.argv[1])",resourceFixture],{windowsHide:true});
fs.writeFileSync(imageManifest,JSON.stringify([resourceFixture]));
const small={type:'drawnix',version:1,source:'synthetic',viewport:{zoom:1,origination:[-500,-250]},theme:{themeColorMode:'default'},elements:[
 {id:'root',type:'mindmap',layout:'right',points:[[-300,80]],data:{topic:{type:'paragraph',children:[{text:'桌面主题树'}]}},children:[{id:'child',type:'mind_child',data:{topic:{type:'paragraph',children:[{text:'子主题'}]}},children:[]}]},
 {id:'shape',type:'geometry',shape:'rectangle',points:[[50,120],[250,200]],fill:'#b8e6d8',text:{type:'paragraph',children:[{text:'桌面流程节点'}]}},
 {id:'edge',type:'arrow-line',shape:'straight',points:[[-200,110],[50,160]],source:{marker:'none'},target:{boundId:'shape',connection:[0,0.5],marker:'arrow'},texts:[]},
 {id:'image',type:'image',points:[[50,300],[276,444]],url:'data:image/png;base64,'+fs.readFileSync(resourceFixture).toString('base64')}
]};
fs.writeFileSync(fixture,JSON.stringify(small));
return { fixture, imageManifest, exportBase, small };
}
export async function measureWhiteboardMemory(ps,pid,page,label){
 const rows=JSON.parse(ps(`$allBoardProcesses=Get-CimInstance Win32_Process;$boardIds=[System.Collections.Generic.HashSet[int]]::new();[void]$boardIds.Add(${pid});for($depth=0;$depth -lt 8;$depth++){foreach($p in $allBoardProcesses){if($boardIds.Contains([int]$p.ParentProcessId)){[void]$boardIds.Add([int]$p.ProcessId)}}};@($boardIds|ForEach-Object{Get-Process -Id $_ -ErrorAction SilentlyContinue}|Select-Object Id,ProcessName,WorkingSet64,PrivateMemorySize64)|ConvertTo-Json`));
 const observed=Array.isArray(rows)?rows:[rows],list=observed.filter(p=>['mosaicmind','msedgewebview2'].includes(p.ProcessName));return {label,excludedObserverProcesses:observed.filter(p=>!list.includes(p)),workingSetBytes:list.reduce((n,p)=>n+p.WorkingSet64,0),privateBytes:list.reduce((n,p)=>n+p.PrivateMemorySize64,0),processes:list,js:await page.evaluate(()=>performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null)};
}
export function readWhiteboardPngPixels(file) {
 return JSON.parse(execFileSync('python',['-X','utf8','-c',"from PIL import Image; import json,sys; im=Image.open(sys.argv[1]).convert('RGBA'); p=list(im.get_flattened_data()); print(json.dumps({'width':im.width,'height':im.height,'resourcePixels':sum(r>200 and b>150 and g<90 and a>0 for r,g,b,a in p),'childBorderPixels':sum(b>160 and r>90 and r<210 and g>60 and g<190 and a>0 for r,g,b,a in p)}))",file],{encoding:'utf8',windowsHide:true}));
}
export function largeWhiteboardFixture(small) {
 return {...small,viewport:{zoom:1,origination:[-40,-80]},elements:Array.from({length:4800},(_,n)=>({id:'large-'+n,type:'geometry',shape:'rectangle',points:[[(n%80)*130,Math.floor(n/80)*75],[(n%80)*130+110,Math.floor(n/80)*75+50]],text:{type:'paragraph',children:[{text:'节点 '+n}]},fill:n%2?'#b8e6d8':'#fff'}))};;
}

export async function readFirstWhiteboardElement(call,binding,documentId) {
 const value=await binding(documentId),snapshot=Object.fromEntries(Object.entries(value).filter(([k])=>['documentId','sessionId','localVersion','expectedRevision'].includes(k)));
 return call({action:'read',documentId,source:'draft',offset:0,limit:1,snapshot});
}
export async function checkSmallWhiteboardViewport(page,shot,check) {
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:680,height:640,deviceScaleFactor:1,mobile:false});
 await page.locator('.drawnix select').filter({visible:true}).selectOption('dark');
 const themeButton=page.getByRole('button',{name:'切换深色主题',exact:true});if(await themeButton.count())await themeButton.click();
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 check('small viewport toolbar wraps and host dark theme applies',await page.locator('.whiteboard-toolbar').first().evaluate(n=>n.scrollWidth<=n.clientWidth+2)&&await page.evaluate(()=>document.documentElement.dataset.theme==='dark'));
 check('small viewport host controls stay within the visible width',await page.locator('.whiteboard-toolbar').first().evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1));
 check('dark canvas preserves readable text on explicit white shapes',await page.getByText('节点 2',{exact:true}).evaluate(n=>getComputedStyle(n).color==='rgb(32, 32, 32)'));
 await shot('04b-small-dark');
 const focusButton=page.getByRole('button',{name:'显示白板列表',exact:true});await focusButton.focus();await page.keyboard.press('Tab');
 check('Tab traverses host controls without stealing board input',await page.getByRole('button',{name:'新建白板',exact:true}).evaluate(n=>document.activeElement===n));
 await cdp.send('Emulation.clearDeviceMetricsOverride');
 await page.getByRole('button',{name:'切换浅色主题',exact:true}).click();await cdp.detach();
}

export async function whiteboardDragTarget(page,out) {
 const handle=await page.waitForFunction(()=>{
  const candidates=[...document.querySelectorAll('.whiteboard-session:not([hidden]) [data-slate-string]')].filter(n=>n.textContent==='节点 0');
  for(const n of candidates){
   const target=n.closest('foreignObject')??n,box=target.getBoundingClientRect(),style=getComputedStyle(target);
   if(!n.isConnected||box.width<=0||box.height<=0||style.visibility==='hidden'||style.display==='none'||box.right<=0||box.bottom<=0||box.x>=innerWidth||box.y>=innerHeight)continue;
   const value={x:box.x,y:box.y,width:box.width,height:box.height},key=JSON.stringify(value);
   if(target.dataset.whiteboardMeasuredRect!==key){target.dataset.whiteboardMeasuredRect=key;continue;}
   return {...value,html:n.outerHTML,parent:n.parentElement.outerHTML};
  }
  return false;
 },null,{polling:'raf',timeout:30000});
 const box=await handle.jsonValue();await handle.dispose();
 fs.writeFileSync(path.join(out,'large-drag-target.json'),JSON.stringify(box,null,2));return box;
}

export async function checkWhiteboardMcpLifecycle(page,call,originalId,check) {
 const button=name=>page.getByRole('button',{name,exact:true});
 const bind=async id=>{const s=(await call({action:'state',documentId:id})).data.snapshot;return {documentId:id,sessionId:s.sessionId,localVersion:s.localVersion,expectedRevision:s.expectedRevision};};
 async function confirm(request) {
  const pending=await call(request);check('lifecycle '+request.action+' requires user continuation',pending.state==='awaiting_user');
  await button('AI 与外部连接').click();await button('刷新白板待确认任务').click();await button('确认并续办原任务').click();
  let result;for(let n=0;n<200;n++){result=await call({action:'task_get',operationId:request.operationId});if(!['unknown','awaiting_user'].includes(result.state))break;await new Promise(r=>setTimeout(r,50));}
  check('lifecycle '+request.action+' continues original task',result.state==='completed');await button('关闭面板').click();return result;
 }
 const original=await bind(originalId),before=(await call({action:'state',documentId:originalId})).data.snapshot;
 const deniedImage=await call({action:'edit',operationId:crypto.randomUUID(),...original,commands:[{kind:'add',parentId:null,element:{id:'unapproved-image',type:'image',points:[[0,0],[100,80]],url:'mosaicmind-resource://'+crypto.randomUUID()}}]});
 const after=(await call({action:'state',documentId:originalId})).data.snapshot;
 check('MCP unapproved image is rejected before draft/undo/render mutation',deniedImage.error?.code==='resource_denied'&&before.localVersion===after.localVersion&&before.elementCount===after.elementCount&&before.undo===after.undo);
 const id=crypto.randomUUID(),created=await call({action:'create',operationId:id,title:'MCP lifecycle synthetic'});
 check('MCP creates durable board without switching active draft',created.state==='committed'&&await page.getByLabel('白板名称').inputValue()==='fixture');
 check('MCP paged list includes created board',(await call({action:'list',trash:false,offset:0})).data.items.some(i=>i.id===id));
 const rejected=await call({action:'edit',operationId:crypto.randomUUID(),...await bind(id),commands:[{kind:'rename',title:'forbidden inactive edit'}]});check('MCP cannot edit nonactive document by silently switching',rejected.error?.code==='stale_snapshot');
 await confirm({action:'open',operationId:crypto.randomUUID(),documentId:id});
 const rename=await call({action:'edit',operationId:crypto.randomUUID(),...await bind(id),commands:[{kind:'rename',title:'MCP renamed board'}]});check('MCP rename is reflected in the real title field',rename.state==='applied'&&await page.getByLabel('白板名称').inputValue()==='MCP renamed board');
 const saved=await call({action:'save',operationId:crypto.randomUUID(),...await bind(id)});check('MCP fixed save returns native original receipt',saved.state==='committed'&&saved.data.receipt.documentId===id);
 await confirm({action:'close',operationId:crypto.randomUUID(),...await bind(id)});
 await confirm({action:'open',operationId:crypto.randomUUID(),documentId:originalId});
}

export function checkWhiteboardPngPixels(file,out,check) {
 const pixels=readWhiteboardPngPixels(file);
 check('PNG really contains managed image pixels and child-topic border',pixels.resourcePixels>100&&pixels.childBorderPixels>20);
 fs.writeFileSync(path.join(out,'png-pixels.json'),JSON.stringify(pixels,null,2));
}
