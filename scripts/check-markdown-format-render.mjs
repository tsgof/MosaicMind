import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'vite';

const out = path.resolve('docs/audit/markdown-format-render-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const fixturePath = path.resolve('docs/verification/fixtures/markdown-format-test.md');
const source = fs.readFileSync(fixturePath, 'utf8');
const workerFile = fs.readdirSync(path.resolve('dist/assets')).find((name) => /^markdownPreview\.worker-.*\.js$/.test(name));
assert.ok(workerFile, 'Build the app before checking the production preview worker');
const html = `<!doctype html><meta charset="utf-8"><body><script type="module">
import * as pdfjs from '/node_modules/pdfjs-dist/build/pdf.mjs';
import worker from '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc=worker;
window.run = async (source) => {
 const previewWorker=new Worker(${JSON.stringify('/dist/assets/' + workerFile)},{type:'module'});
 try {
  const result=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Production preview worker timed out')),30000);
   previewWorker.onmessage=(event)=>{clearTimeout(timer);resolve(event.data)};
   previewWorker.onerror=(event)=>{clearTimeout(timer);reject(Error(event.message))};
   previewWorker.postMessage({requestId:1,noteId:'test',localVersion:1,source:'公式 $x^2$ 和普通文本'});
  });
  if(result.error||!result.analysisJson?.includes('katex'))throw Error('Production preview worker failed: '+(result.error||'missing KaTeX'));
 } finally { previewWorker.terminate(); }
 const {convertMarkdownExport,markdownExportFormats}=await import('/src/services/markdownFormatExport.ts');
 const outputs=[];
 for(const item of markdownExportFormats){
  const sharedArrayBufferBefore=window.SharedArrayBuffer,epubGlobalBefore=window.epubGen;
  const result=await convertMarkdownExport(source,'MosaicMind 格式渲染验收',item.id);
  if(item.id==='epub'&&(window.SharedArrayBuffer!==sharedArrayBufferBefore||window.epubGen!==epubGlobalBefore))throw Error('EPUB bundle leaked temporary globals');
  if(!result.data.length)throw Error(item.id+' returned empty output');
  const bytes=result.data;let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  const output={id:item.id,format:result.format,size:bytes.length,base64:btoa(binary)};
  if(item.id==='png'){
   const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
   const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
   const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(bitmap,0,0);
   const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;let ink=0;
   for(let i=0;i<pixels.length;i+=16)if(pixels[i]<245||pixels[i+1]<245||pixels[i+2]<245)ink++;
   if(canvas.width!==640||canvas.height<500||ink<100)throw Error('PNG dimensions or rendered ink check failed');
   let topInk=0;for(let y=0;y<Math.min(300,canvas.height);y+=2)for(let x=0;x<canvas.width;x+=2){const i=(y*canvas.width+x)*4;if(pixels[i]<245||pixels[i+1]<245||pixels[i+2]<245)topInk++}
   if(topInk<200)throw Error('PNG heading and introductory content appear missing');
   output.visual={width:canvas.width,height:canvas.height,inkSamples:ink,preview:canvas.toDataURL('image/png')};bitmap.close();
  }
  if(item.id==='pdf'){
   const loading=pdfjs.getDocument({data:bytes,isEvalSupported:false});const pdf=await loading.promise;
   if(pdf.numPages<1)throw Error('PDF has no pages');
   const previews=[];
   for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
    const page=await pdf.getPage(pageNumber),viewport=page.getViewport({scale:1.5});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    const context=canvas.getContext('2d',{willReadFrequently:true});
    await page.render({canvasContext:context,viewport}).promise;
    const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;let ink=0;
    for(let i=0;i<pixels.length;i+=16)if(pixels[i]<245||pixels[i+1]<245||pixels[i+2]<245)ink++;
    if(ink<100)throw Error('PDF page '+pageNumber+' appears blank');
    previews.push({page:pageNumber,width:canvas.width,height:canvas.height,inkSamples:ink,preview:canvas.toDataURL('image/png')});
   }
   output.visual={pages:pdf.numPages,previews};
   await loading.destroy();
  }
  outputs.push(output);
 }
 return outputs;
};
</script>`;
fs.writeFileSync(path.join(out, 'index.html'), html);

const server = await createServer({
  server: { host: '127.0.0.1', port: 19877, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } },
});
await server.listen();
const executable = process.env.MOSAICMIND_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'browser-profile');
const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let socket;
try {
  const identity = execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' });
  fs.writeFileSync(path.join(out, 'browser-identity.json'), identity);
  const processInfo = JSON.parse(identity);
  assert.equal(path.normalize(processInfo.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
  assert.ok(processInfo.CommandLine.includes(profile));
  assert.ok(processInfo.CreationDate);
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(activePort); i++) await wait(100);
  assert.ok(fs.existsSync(activePort), 'Edge remote debugging endpoint did not start');
  const port = Number(fs.readFileSync(activePort, 'utf8').split('\n')[0]);
  const target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find((item) => item.type === 'page');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data), request = pending.get(message.id);
    if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(Error(JSON.stringify(message.error))) : request.resolve(message.result); }
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout ' + method)); }, 120000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  try {
    await call('Page.navigate', { url: 'http://127.0.0.1:19877/' + path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/') });
    for (let i = 0; i < 150 && !(await evaluate('typeof window.run === "function"')); i++) await wait(100);
    const results = await evaluate(`window.run(${JSON.stringify(source)})`);
    assert.equal(results.length, 12);
    for (const result of results) {
      const bytes = Buffer.from(result.base64, 'base64');
      assert.equal(bytes.length, result.size, result.id + ' byte length mismatch');
      if (result.id === 'pdf') assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
      if (result.id === 'png') assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
      if (result.id === 'docx' || result.id === 'epub') assert.deepEqual([...bytes.subarray(0, 4)], [80, 75, 3, 4]);
      fs.writeFileSync(path.join(out, 'sample.' + result.format), bytes);
      delete result.base64;
      if (result.visual?.previews) {
        for (const page of result.visual.previews) {
          fs.writeFileSync(path.join(out, 'pdf-page-' + page.page + '-rendered.png'), Buffer.from(page.preview.split(',')[1], 'base64'));
          delete page.preview;
        }
      }
      if (result.visual?.preview) {
        fs.writeFileSync(path.join(out, result.id + '-rendered.png'), Buffer.from(result.visual.preview.split(',')[1], 'base64'));
        delete result.visual.preview;
      }
    }
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ passed: true, fixture: fixturePath, outputCount: results.length, results }, null, 2));
    console.log(JSON.stringify({ passed: true, out, results }, null, 2));
  } finally {
    await call('Browser.close').catch(() => {});
  }
} finally {
  socket?.close();
  await server.close();
}
