import { featuresPhase } from './mcp-desktop-features.mjs';
import { lifecyclePhase } from './mcp-desktop-lifecycle.mjs';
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
if (!/^com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}$/.test(appId) || !['features', 'reopen', 'crash-ready', 'crash-recover', 'lifecycle'].includes(phase) || !pid) throw Error('Exact isolated identity required');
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
  const client = new Client({ name: 'MosaicMind synthetic SDK client', version: '1.32.2' });
  const transport = new StdioClientTransport({ ...config, stderr: 'pipe' });
  let stderr = ''; transport.stderr?.on('data', b => { stderr += b; });
  clients.push(client); await client.connect(transport);
  save('mcp-client', { sdk: '@modelcontextprotocol/sdk', version: '1.32.2', serverInfo: client.getServerVersion(), capabilities: client.getServerCapabilities(), transport: 'stdio', command: config.command });
  const tools = await client.listTools();
  save(phase + '-mcp-discovery', tools);
  const expectedTools = ['operations_capacity', 'operations_maintain', 'documents_export_source', 'notes_state',
    'mindmaps_list', 'mindmaps_read', 'mindmaps_open', 'mindmaps_state', 'mindmaps_create', 'mindmaps_edit', 'mindmaps_save',
    'scope_get', 'operations_list', 'operations_retry', 'operations_cancel', 'notes_list', 'notes_read', 'notes_open',
    'notes_create', 'notes_patch', 'notes_save', 'notes_markdown_copy', 'operations_get'];
  check('real SDK discovers the exact 23 versioned tools across external process',
    JSON.stringify(tools.tools.map(t => t.name).sort()) === JSON.stringify(expectedTools.sort()) &&
    tools.tools.every(t => t.inputSchema?.type === 'object' && t.outputSchema?.type === 'object'));
  const tool = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    if (!result.structuredContent) throw Error('Missing structured output');
    save('mcp-last-result', result); return result.structuredContent;
  };
  if (phase === 'lifecycle') {await lifecyclePhase({ get raw(){return raw;}, set raw(value){raw=value;}, get config(){return config;}, get cdp(){return cdp;}, get check(){return check;}, get click(){return click;}, get until(){return until;}, get evaluate(){return evaluate;}, get save(){return save;}, get checks(){return checks;} });} else if (phase !== 'features') {
    const fixed = read('mcp-persistent-intents');
    check('restart creates no inherited authority', (await tool('operations_get', { projectId: null, operationId: fixed.create.operationId })).error?.code === 'permission_denied');
    await evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
    await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select'); e.value=${JSON.stringify(fixed.principalId)}; e.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await click('授权此连接');
    const original = await tool('operations_get', { projectId: null, operationId: fixed.create.operationId });
    check('restart returns original creation receipt rather than current revision', original.correlationId === fixed.created.correlationId && original.revision === 1);
    check('restart replays original fixed create without duplicating', JSON.stringify(await tool('notes_create', fixed.create)) === JSON.stringify(fixed.created));
    check('restart rejects different input for persisted identity', (await tool('notes_create', { ...fixed.create, source: 'changed' })).error?.code === 'operation_mismatch');
    check('restart original copy receipt visible only after explicit principal authorization', (await tool('operations_get', { projectId: null, operationId: fixed.copyOperation })).state === 'committed');
    check('restart saved source is exact and latest UI revision stays separate', (await tool('notes_read', { projectId: null, noteId: fixed.created.noteId, source: 'saved' })).data.source === fixed.create.source.replace('MCP','DUO'));
    if (fixed.pendingOperation) {
      await click('关闭面板');
      await tool('notes_open', { projectId: null, noteId: fixed.legacyId });
      const pending = await tool('operations_get', { projectId: null, operationId: fixed.pendingOperation });
      await click('AI 与外部连接');
      if (phase === 'crash-ready') {
        check('pending confirmation survives application restart without inheriting approval', pending.state === 'awaiting_user');
        // Synthetic DB fixture only: pause intent publication after the approval transaction is durable.
        // Finite computation avoids a permanently held database if this validation itself fails.
        await invoke('plugin:sql|execute', { db:'sqlite:mosaicmind.db', query:`CREATE TRIGGER mcp_fixture_pause_copy BEFORE INSERT ON document_copy_intents WHEN NEW.operation_id='${fixed.pendingOperation}' BEGIN SELECT sum(x) FROM (WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<10000000) SELECT x FROM n); END;`, values:[] });
        await click('确认有损转换并继续原操作');
        await until(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT metadata FROM application_operations WHERE operation_id=$1',values:[${JSON.stringify(fixed.pendingOperation)}]}).then(rows=>JSON.parse(rows[0].metadata).phase==='running')`);
        const rows = await invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT metadata FROM application_operations WHERE operation_id=$1', values: [fixed.pendingOperation] });
        check('approved original operation is durable before the held domain commit', JSON.parse(rows[0].metadata).phase === 'running');
        check('held original operation has not created a copy', !(await invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT id FROM notes WHERE id=$1', values: [fixed.pendingOperation] })).length);
        save(phase + '-mcp-summary', { passed: checks.length, failed: 0, heldOperation: fixed.pendingOperation });
      } else if (phase === 'crash-recover') {
        await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:'DROP TRIGGER IF EXISTS mcp_fixture_pause_copy',values:[]});
        check('approved but unsubmitted task requires a fresh trusted approval after process death', pending.state === 'awaiting_user');
        await click('确认有损转换并继续原操作');
        let resumed;
        for(let i=0;i<100;i++){resumed=await tool('operations_get',{projectId:null,operationId:fixed.pendingOperation});if(['committed','failed','cancelled','conflict','unknown'].includes(resumed.state))break;await wait(30);}
        check('fresh UI approval continues the original task without a replacement ID', resumed.state==='committed'&&resumed.noteId===fixed.pendingOperation);
        save('mcp-persistent-intents', {...fixed,pendingCommitted:true});
        await click('停止连接并撤销授权'); await click('关闭面板');
        save(phase + '-mcp-summary', { passed: checks.length, failed: 0 });
      } else {
        check('recovered original copy remains committed across another restart', pending.state==='committed'&&pending.noteId===fixed.pendingOperation);
        await click('停止连接并撤销授权'); await click('关闭面板');
        save(phase + '-mcp-summary', { passed: checks.length, failed: 0 });
      }
    } else {
      await click('停止连接并撤销授权'); await click('关闭面板');
      save(phase + '-mcp-summary', { passed: checks.length, failed: 0 });
    }
  } else {await featuresPhase({ get check(){return check;}, get tool(){return tool;}, get evaluate(){return evaluate;}, get click(){return click;}, get save(){return save;}, get until(){return until;}, get cdp(){return cdp;}, get raw(){return raw;}, set raw(value){raw=value;}, get config(){return config;}, get invoke(){return invoke;}, get wait(){return wait;}, get read(){return read;}, get button(){return button;}, get out(){return out;}, get stderr(){return stderr;}, set stderr(value){stderr=value;}, get checks(){return checks;} });}
} finally {
  const shutdown = setTimeout(() => { save(phase + '-driver-shutdown-timeout', { resources: process.getActiveResourcesInfo() }); process.exit(1); }, 15000);
  shutdown.unref();
  save(phase + '-driver-shutdown', { step: 'clients', resources: process.getActiveResourcesInfo() });
  await raw?.close().catch(() => {});
  for (const c of clients) await c.close().catch(() => {});
  save(phase + '-driver-shutdown', { step: 'websocket', resources: process.getActiveResourcesInfo() });
  socket.close();
  socket.onclose = () => { save(phase + '-driver-shutdown', { step: 'closed', resources: process.getActiveResourcesInfo() }); };
}
