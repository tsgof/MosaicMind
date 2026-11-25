// External SDK stdio process -> isolated installed-style EXE -> named pipe -> renderer -> real Repository.
// CDP is used only by the test harness to grant in the synthetic UI and observe it, never by the product interface.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { codexHost, harnessHost } from './mcp-host-clients.mjs';
import { minimalClient } from './mcp-minimal-client.mjs';
const [out, appId, phase, port, pidText] = process.argv.slice(2), pid = Number(pidText);
if (!/^com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}$/.test(appId) || !['documents-create', 'documents-reopen'].includes(phase) || !pid) throw Error('Exact isolated identity required');
const save = (name, value) => fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(value, null, 2));
const read = name => JSON.parse(fs.readFileSync(path.join(out, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const wait = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 250; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(t.url)); } catch {}
  if (target) break; await wait(100);
}
if (!target) throw Error('WebView unavailable');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });
let sequence = 0;
const pending = new Map(), checks = [];
socket.onmessage = e => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result); } };
const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails)); return r.result?.value; };
const until = async expression => { for (let i = 0; i < 300; i++) { if (await evaluate(expression)) return; await wait(50); } throw Error('UI timeout: ' + expression); };
const invoke = (name, args = {}) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const check = (name, value, detail) => { checks.push({ name, passed: !!value, detail }); save(phase + '-mcp-checks', checks); if (!value) throw Error(name); };
const button = label => `[...document.querySelectorAll('button')].find(e=>(e.textContent.trim()===${JSON.stringify(label)}||e.getAttribute('aria-label')===${JSON.stringify(label)})&&!e.disabled)`;
const click = async label => { await until(`!!(${button(label)})`); await evaluate(`(${button(label)}).click()`); };
const clients = [];
let raw;
try {
  await until(`!!document.querySelector('.app-shell')`);
  const env = await invoke('draft_recovery_environment'), launch = read(phase + '-launch'), machine = read('machine');
  const observed = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${pid}|Select-Object Id,Path,@{Name='startedAt';Expression={$_.StartTime.ToString('o')}}|ConvertTo-Json`], { encoding: 'utf8' }));
  check('PID EXE StartTime appId storage verified before any UI mutation', observed.Path === launch.executable && Date.parse(observed.startedAt) === Date.parse(launch.startedAt) && env.appId === appId && env.pid === pid && env.database.toLowerCase() === machine.database.toLowerCase() && await invoke('plugin:app|identifier') === appId);
  const dbs = await invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'PRAGMA database_list', values: [] });
  check('SQLite connection points only to isolated synthetic storage', dbs.some(r => path.resolve(r.file).toLowerCase() === path.resolve(env.database).toLowerCase()));
  save(phase + '-identity', { ...env, verified: true, executable: launch.executable, startedAt: launch.startedAt });
  await click('AI 与外部连接'); await click('启用本地 MCP 连接');
  await until(`!!document.querySelector('textarea[readonly]')`);
  const config = JSON.parse(await evaluate(`document.querySelector('textarea[readonly]').value`));
  check('configuration uses the exact isolated EXE without npm/dev server', config.command.toLowerCase() === launch.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
  const toml=await evaluate(`document.querySelectorAll('textarea[readonly]')[1].value`);
  fs.writeFileSync(path.join(out,'codex-panel.toml'),toml);
  const parsedToml=JSON.parse(execFileSync('python',['-c','import json,sys,tomllib;print(json.dumps(tomllib.loads(sys.argv[1])["mcp_servers"]["mosaicmind"]))',toml],{encoding:'utf8'}));
  check('actual panel Codex TOML parses Windows command and endpoint arguments exactly',parsedToml.command===config.command&&JSON.stringify(parsedToml.args)===JSON.stringify(config.args));
  const client = new Client({ name: 'MosaicMind synthetic SDK client', version: '1.32.2' });
  const transport = new StdioClientTransport({ ...config, stderr: 'pipe' });
  let stderr = ''; transport.stderr?.on('data', b => { stderr += b; });
  clients.push(client); await client.connect(transport);
  save('mcp-client', { sdk: '@modelcontextprotocol/sdk', version: '1.32.2', serverInfo: client.getServerVersion(), capabilities: client.getServerCapabilities(), transport: 'stdio', command: config.command });
  const tools = await client.listTools();
  check('SDK discovers strict Markdown, independent map and source-export schemas', ['notes_create','notes_state','mindmaps_create','mindmaps_edit','mindmaps_save','mindmaps_read','documents_export_source'].every(name => tools.tools.some(t => t.name === name && t.inputSchema.additionalProperties === false && t.outputSchema)));
  save(phase+'-tools', tools);
  const tool = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    if (!r.structuredContent) throw Error('missing structured result');
    save(phase+'-last-result',r.structuredContent); return r.structuredContent;
  };
  check('new bridge is unauthorised', (await tool('mindmaps_list',{projectId:null})).error?.code==='permission_denied');
  await evaluate(`{ for (const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿','独立授权思维导图','独立允许请求源文件导出']) { const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input'); if(e&&!e.checked)e.click(); } }`);
  if (phase==='documents-reopen') {
    const fixed=read('documents-fixed');
    await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select'); e.value=${JSON.stringify(fixed.principalId)}; e.dispatchEvent(new Event('change',{bubbles:true}));}`);
  }
  await click('授权此连接');
  let fixed;
  if (phase==='documents-create') {
    const source='# 项目实施计划\r\n\r\n## 目标\r\n交付 Markdown 与独立导图 🧩 é  \r\n';
    const markdown={projectId:null,operationId:crypto.randomUUID(),title:'项目实施计划',source};
    const map={projectId:null,operationId:crypto.randomUUID(),title:'项目实施计划 · 导图',topics:[{id:'root',parentId:null,order:0,text:'项目实施计划'},...['目标','阶段安排','技术方案','风险','验收标准'].flatMap((text,i)=>[{id:`b${i}`,parentId:'root',order:i,text},{id:`b${i}a`,parentId:`b${i}`,order:0,text:text+'一'},{id:`b${i}b`,parentId:`b${i}`,order:1,text:text+'二 🧩'}])]};
    const md=await tool('notes_create',markdown), mm=await tool('mindmaps_create',map);
    check('real native Markdown and map creates commit with stable IDs and original domain receipts',md.state==='committed'&&mm.state==='committed'&&md.noteId===markdown.operationId&&mm.object?.id===map.operationId&&mm.noteId===null&&mm.data.mapReceipt.revision===1);
    fixed={principalId:(await tool('scope_get',{})).data.scope.principalId,markdown,map,md,mm}; save('documents-fixed',fixed);
    check('same operation and arguments return exact original map receipt',JSON.stringify(await tool('mindmaps_create',map))===JSON.stringify(mm));
    check('changed original arguments are rejected', (await tool('mindmaps_create',{...map,title:'different'})).error?.code==='operation_mismatch');
    check('export path injection is rejected', (await tool('documents_export_source',{projectId:null,object:mm.object,expectedRevision:1,operationId:crypto.randomUUID(),path:'C:/arbitrary.mosaicmap'})).error?.code==='invalid_arguments');
    check('foreign project denied',(await tool('mindmaps_read',{projectId:crypto.randomUUID(),mapId:map.operationId,source:'saved',expectedRevision:1})).error?.code==='permission_denied');
    const noArguments=await client.callTool({name:'scope_get'});
    check('SDK no-argument scope call may omit arguments',noArguments.structuredContent?.data.scope.principalId===fixed.principalId);
    check('required arguments remain strict',(await client.callTool({name:'notes_save'})).structuredContent?.error?.code==='invalid_arguments');
    check('native bridge EXE and observed start time are displayed without vendor claims',await evaluate(`document.querySelector('dialog').textContent.includes(${JSON.stringify(launch.executable)})&&document.querySelector('dialog').textContent.includes('启动时间：')&&document.querySelector('dialog').textContent.includes('签名：未核验')`));
    const big={projectId:null,operationId:crypto.randomUUID(),title:'synthetic range budget',topics:Array.from({length:130},(_,i)=>({id:'p'+i,parentId:i?'p0':null,order:i,text:i===0?'\u0000'.repeat(4096):'主题 '+i,note:i===0?'\u0000'.repeat(65536):i<7?'文🧩é'.repeat(10000):''}))};
    check('large escaped Unicode map commits through the original domain',(await tool('mindmaps_create',big)).state==='committed');
    const received=[];let pageCalls=0;
    for(let offset=0;;){
      const page=await client.callTool({name:'mindmaps_read',arguments:{projectId:null,mapId:big.operationId,source:'saved',expectedRevision:1,offset}});
      check('complete real RPC frame fits one MiB page '+pageCalls,Buffer.byteLength(JSON.stringify({jsonrpc:'2.0',id:'x'.repeat(128),result:page})+'\n')<=1024*1024);
      if(page.structuredContent.error)throw Error('range failed '+page.structuredContent.error.code);
      const part=page.structuredContent.data.mapPage;received.push(...part.topics);pageCalls++;
      if(part.nextOffset===null)break;if(part.nextOffset<=offset||pageCalls>20)throw Error('pagination did not advance');offset=part.nextOffset;
    }
    check('dynamic range fully preserves every topic and worst escaped note in fewer than 65 calls',received.length===130&&pageCalls<65&&received.every((t,i)=>t.text===big.topics[i].text&&t.note===big.topics[i].note));
    check('summary excludes note bodies',(await tool('mindmaps_read',{projectId:null,mapId:big.operationId,source:'saved',expectedRevision:1,summary:true})).data.mapPage.topics.length===0);
    check('selected topics reuse fixed revision',(await tool('mindmaps_read',{projectId:null,mapId:big.operationId,source:'saved',expectedRevision:1,topicIds:['p8','p100']})).data.mapPage.topics.map(t=>t.id).join(',')==='p8,p100');
    const listed=await tool('mindmaps_list',{projectId:null});
    check('list exposes real native snapshot epoch',Number.isInteger(listed.data.mapListVersion));
    check('matching epoch permits offset continuation',!(await tool('mindmaps_list',{projectId:null,offset:1,listVersion:listed.data.mapListVersion})).error);
    await tool('mindmaps_create',{projectId:null,operationId:crypto.randomUUID(),title:'epoch mutation',topics:[{id:'root',parentId:null,order:0,text:'epoch'}]});
    check('concurrent list mutation rejects stale continuation',(await tool('mindmaps_list',{projectId:null,offset:1,listVersion:listed.data.mapListVersion})).error?.code==='version_conflict');
    check('offset compatibility reports missing epoch instead of mixing pages',(await tool('mindmaps_list',{projectId:null,offset:1})).error?.code==='invalid_arguments');
    const maintained=await tool('operations_maintain',{projectId:null});
    check('real bounded maintenance retains complete original receipt',maintained.data.maintained>0&&maintained.data.maintained<=50&&JSON.stringify(await tool('mindmaps_create',map))===JSON.stringify(mm));
    const capacity=(await tool('operations_capacity',{projectId:null})).data.capacity;
    const physical=(await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT * FROM application_operation_capacity',values:[]}))[0];
    check('MCP capacity agrees with physical same-transaction counters',capacity.active===physical.active&&capacity.archived===physical.archived&&capacity.recoveryBytes===physical.recovery_bytes);
    await click('查询操作容量');
    await until(`document.querySelector('dialog').textContent.includes('全库活动任务')`);
    check('UI and MCP report the same capacity',await evaluate(`document.querySelector('dialog').textContent.includes(${JSON.stringify('永久身份 '+capacity.archived)})`));
    const screenshot=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'mcp-reliability-connections.png'),Buffer.from(screenshot.data,'base64'));
    fixed.largeMapId=big.operationId;fixed.pageCalls=pageCalls;save('documents-fixed',fixed);

  } else fixed=read('documents-fixed');
  const {markdown,map}=fixed;
  const mdRead=await tool('notes_read',{projectId:null,noteId:markdown.operationId,source:'saved',expectedRevision:1});
  check('exact CRLF Unicode Markdown survives persistence/reopen',mdRead.data.source===markdown.source);
  const emojiOffset=markdown.source.indexOf('🧩'); const unicode=await tool('notes_read',{projectId:null,noteId:markdown.operationId,source:'saved',expectedRevision:1,offset:emojiOffset,limit:2}); check('real MCP range returns a complete surrogate pair',unicode.data.source==='🧩');
  const topics=[]; for(let offset=0;;){const r=await tool('mindmaps_read',{projectId:null,mapId:map.operationId,source:'saved',expectedRevision:phase==='documents-create'?1:2,offset});if(r.error)throw Error(JSON.stringify(r));topics.push(...r.data.mapPage.topics);if(r.data.mapPage.nextOffset===null)break;offset=r.data.mapPage.nextOffset;}
  check('fixed revision pages completely verify multi-level Chinese map',topics.length===(phase==='documents-create'?16:17)&&topics.filter(t=>t.parentId==='root').length===5);
  check('original operation query across current authorised subject',(await tool('operations_get',{projectId:null,operationId:map.operationId})).data.mapReceipt.requestHash===fixed.mm.data.mapReceipt.requestHash);
  await click('关闭面板');
  if(phase==='documents-create'){
    const opened=await tool('mindmaps_open',{projectId:null,mapId:map.operationId,topicId:'b2a'});
    await until(`!!document.querySelector('.map-host:not([hidden]) .map-workbench')`);
    await click('切换大纲');
    const targetSelected = `!!document.querySelector('#map-outline-b2a[aria-selected="true"]')`;
    await until(targetSelected);
    check('MCP open activates actual standalone-map UI and selects the target',opened.state==='queried'&&await evaluate(targetSelected));
    const capture=await cdp('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(path.join(out,'mcp-opened-map.png'),Buffer.from(capture.data,'base64'));
    const edit={projectId:null,mapId:map.operationId,sessionId:opened.sessionId,localVersion:opened.localVersion,expectedRevision:1,operationId:crypto.randomUUID(),commands:[{type:'add',id:'risk-extra',parentId:'b3',text:'外部结构化新增'},{type:'topics',ids:['b3'],patch:{note:'固定快照回执风险'}},{type:'document',patch:{layout:'right'}}]};
    const changed=await tool('mindmaps_edit',edit); check('batch edit is a draft and synchronises visible software',changed.state==='draft_applied');
    const state=await tool('mindmaps_state',{projectId:null,mapId:map.operationId});
    const saved=await tool('mindmaps_save',{projectId:null,mapId:map.operationId,sessionId:state.sessionId,localVersion:state.localVersion,expectedRevision:state.revision,operationId:crypto.randomUUID()});
    check('fixed external save returns actual revision 2',saved.state==='committed'&&saved.data.mapReceipt?.revision===2);
    check('repeated edit does not add nodes or revisions',JSON.stringify(await tool('mindmaps_edit',edit))===JSON.stringify(changed));
    fixed.saved=saved; save('documents-fixed',fixed);
    await click('AI 与外部连接');
    const exportTasks=[];
    for(const [kind,id,revision] of [['note',markdown.operationId,1],['mindmap',map.operationId,2]]){
      const operationId=crypto.randomUUID(); const r=await tool('documents_export_source',{projectId:null,object:{kind,id},expectedRevision:revision,operationId});
      check(kind+' source export requires trusted UI approval',r.state==='awaiting_user');
      await until(`!![...document.querySelectorAll('section[aria-label="待确认源文件导出"] button')].find(b=>b.textContent.includes(${JSON.stringify(operationId)}))`);
      await evaluate(`[...document.querySelectorAll('section[aria-label="待确认源文件导出"] button')].find(b=>b.textContent.includes(${JSON.stringify(operationId)})).click()`);
      let published; for(let i=0;i<120;i++){published=await tool('operations_get',{projectId:null,operationId});if(['committed','failed','cancelled'].includes(published.state))break;await wait(50);}
      check(kind+' source export is actually published and read-back verified',published.state==='committed'&&published.data.file?.published&&published.data.file.files[0].sha256.length===64);
      exportTasks.push(published);
    }
    fixed.exportTasks=exportTasks; save('documents-fixed',fixed);
    check('actual exported Markdown equals fixed saved bytes',fs.readFileSync(path.join(out,'exported.md'),'utf8')===markdown.source);
    const exchange=JSON.parse(fs.readFileSync(path.join(out,'exported.mosaicmap'),'utf8'));
    check('actual map source export includes all topics, notes and layout',exchange.document.topics.length===17&&exchange.document.layout==='right'&&exchange.document.topics.some(t=>t.id==='risk-extra'));
    const codex=await codexHost(config,out);
    try{save('documents-codex-discovery',codex.status);check('actual installed Codex app-server discovers new tools (no model turn)',JSON.stringify(codex.status).includes('mindmaps_create')&&JSON.stringify(codex.status).includes('documents_export_source'));}finally{await codex.close();}
  } else {
    await click('AI 与外部连接');
    check('original save receipt remains queryable after physical reopen',(await tool('operations_get',{projectId:null,operationId:fixed.saved.operationId})).data.mapReceipt?.revision===2);
    for(const exported of fixed.exportTasks)check('original file publication result persists after reopen',(await tool('operations_get',{projectId:null,operationId:exported.operationId})).data.file?.published===true);
  }
  await click('停止连接并撤销授权'); await click('关闭面板');
  save(phase+'-summary',{passed:checks.length,failed:0,modelSession:'pending: no isolated model credentials supplied'});
} finally {
  for(const c of clients)await c.close().catch(()=>{});
  socket.close();
}
