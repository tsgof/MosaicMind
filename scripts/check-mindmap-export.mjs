import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'vite';
const out = path.resolve('docs/audit/map-export-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const html = `<!doctype html><meta charset="utf-8"><body><script type="module">
import {newDocument,applyCommand} from '/src/mindmap/domain.ts';
import {generateExport,prepareExportScene} from '/src/mindmap/export.ts';
import {defaultExportOptions,planPrintPages} from '/src/mindmap/exportPlan.ts';
import * as pdfjs from '/node_modules/pdfjs-dist/build/pdf.mjs';
import worker from '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc=worker;
window.run = async () => {
 const theme={text:'#243440',surface:'#ffffff',background:'#f3f6fa',border:'#ccd8e5'};
 let d=newDocument(null);let branch;
 for(let i=0;i<24;i++) {d=applyCommand(d,{type:'add',parentId:d.rootId});const t=d.topics.at(-1);branch??=t.id;d=applyCommand(d,{type:'topics',ids:[t.id],patch:{text:'分支 '+i+'：中文长文本用于检查分页可读性、标点及完整换行。'.repeat(i%3+1)}});}
 d=applyCommand(d,{type:'add',parentId:branch});const child=d.topics.at(-1).id;
 d=applyCommand(d,{type:'topics',ids:[child],patch:{text:'折叠后隐藏的后代'}});
 d=applyCommand(d,{type:'topics',ids:[branch],patch:{collapsed:true}});
 d=applyCommand(d,{type:'add',parentId:null});const free=d.topics.at(-1).id;
 d=applyCommand(d,{type:'relationship',relationship:{id:'cross',mapId:d.id,sourceId:child,targetId:free,label:'跨范围中文关系标签，分页时保留完整。'.repeat(4),color:'#3344aa',line:'dashed',direction:'both',routing:{kind:'curve',bend:300}}});
 const fixed=JSON.stringify(d),base=defaultExportOptions(),results=[];
 for(const [name,options,format] of [
 ['current',{...base},'svg'],
 ['selection',{...base,scope:'selection',selection:[branch,child,free]},'png'],
 ['fit',{...base,scope:'expanded'},'pdf'],
 ['pages-landscape',{...base,scope:'expanded',pdfMode:'pages'},'pdf'],
 ['pages-portrait',{...base,scope:'expanded',pdfMode:'pages',orientation:'portrait'},'pdf'],
 ]) {
  const result=await generateExport(d,format,theme,options);
  if(JSON.stringify(d)!==fixed)throw Error('source mutated');
  let details={};
  if(format==='pdf') {
   const loading=pdfjs.getDocument({data:new Uint8Array(result.artifact.data),isEvalSupported:false});
   const pdf=await loading.promise;
   if(pdf.numPages!==result.previews.length)throw Error('preview count mismatch');
   details={pages:pdf.numPages,meanChannelDifferences:[]};
   for(let number=1;number<=pdf.numPages;number++) {
    const page=await pdf.getPage(number),viewport=page.getViewport({scale:2});
    const c=document.createElement('canvas');c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
    await page.render({canvasContext:c.getContext('2d'),viewport}).promise;
    if(number===1)details.pdfPreview=c.toDataURL();
    const expected=new Image();expected.src=result.previews[number-1];await expected.decode();
    const ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;ref.getContext('2d').drawImage(expected,0,0,c.width,c.height);
    const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data,b=ref.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let diff=0,count=0;for(let i=0;i<a.length;i+=16){for(let k=0;k<3;k++){diff+=Math.abs(a[i+k]-b[i+k]);count++;}}
    details.meanChannelDifferences.push(diff/count);if(diff/count>10)throw Error('PDF differs from preview on page '+number);
   }
   await loading.destroy();
  }
  if(options.pdfMode==='pages') {
   const scene=prepareExportScene(d,theme,options),pages=planPrintPages(scene.bounds,scene.positions,new Map(d.topics.map(t=>[t.id,t.style.fontSize])),options,scene.labels);
   if(pages.flatMap(p=>[...p.nodeIds]).length!==d.topics.length)throw Error('lost nodes');
   if(pages.flatMap(p=>[...p.labelIds]).length!==1)throw Error('lost labels');
  }
  results.push({name,format,summary:result.summary,warnings:result.warnings,bytes:result.artifact.data,previews:result.previews,...details});
 }
 const controller=new AbortController();let aborted=false;
 try {await generateExport(d,'pdf',theme,{...base,scope:'expanded',pdfMode:'pages'},controller.signal,(completed)=>{if(completed===1)controller.abort();});}
 catch(e){if(e.name!=='AbortError')throw e;aborted=true;}
 if(!aborted)throw Error('generation ignored cancellation');
 results.push({name:'cancel-after-first-page',format:'none',bytes:[],previews:[],aborted});
 return results;
};
</script>`;
fs.writeFileSync(path.join(out, 'index.html'), html);
const server = await createServer({
  server: {
    host: '127.0.0.1',
    port: 19876,
    strictPort: true,
    hmr: false,
    watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
  },
});
await server.listen();
const executable = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'browser-profile');
const child = spawn(
  executable,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profile,
    'about:blank',
  ],
  { windowsHide: true, stdio: 'ignore' },
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let socket;
try {
  const identity = execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`,
    ],
    { encoding: 'utf8' },
  );
  fs.writeFileSync(path.join(out, 'browser-identity.json'), identity);
  const info = JSON.parse(identity);
  assert.equal(path.normalize(info.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
  assert.ok(info.CommandLine.includes(profile));
  assert.ok(info.CreationDate);
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(activePort); i++) await wait(100);
  const port = Number(fs.readFileSync(activePort, 'utf8').split('\n')[0]);
  const target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find((t) => t.type === 'page');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    socket.onopen = r;
    socket.onerror = j;
  });
  let seq = 0;
  const pending = new Map();
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data),
      p = pending.get(m.id);
    if (p) {
      pending.delete(m.id);
      clearTimeout(p.timer);
      m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result);
    }
  };
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq,
        timer = setTimeout(() => {
          pending.delete(id);
          reject(Error('CDP timeout ' + method));
        }, 60000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  try {
    await call('Page.navigate', {
      url:
        'http://127.0.0.1:19876/' +
        path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/'),
    });
    for (let i = 0; i < 150 && !(await evaluate('typeof window.run === "function"')); i++) await wait(100);
    const results = await evaluate('window.run()');
    for (const r of results) {
      fs.writeFileSync(path.join(out, r.name + '.' + r.format), Buffer.from(r.bytes));
      delete r.bytes;
      for (const [i, p] of r.previews.entries())
        fs.writeFileSync(
          path.join(out, r.name + '-preview-' + (i + 1) + '.png'),
          Buffer.from(p.split(',')[1], 'base64'),
        );
      delete r.previews;
      if (r.pdfPreview) {
        fs.writeFileSync(path.join(out, r.name + '-pdf-reader.png'), Buffer.from(r.pdfPreview.split(',')[1], 'base64'));
        delete r.pdfPreview;
      }
    }
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
    assert.ok(results.find((r) => r.name === 'pages-landscape').pages > 1);
    assert.ok(results.find((r) => r.name === 'pages-portrait').pages > 1);
    console.log(JSON.stringify({ passed: true, out, results }, null, 2));
  } finally {
    await call('Browser.close').catch(() => {});
  }
} finally {
  socket?.close();
  await server.close();
}
