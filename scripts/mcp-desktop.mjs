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
  const tools = await client.listTools(); check('real SDK initialize and tools/list across external process', tools.tools.length === 21);
  const tool = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    if (!result.structuredContent) throw Error('Missing structured output');
    save('mcp-last-result', result); return result.structuredContent;
  };
  if (phase === 'lifecycle') {
    raw = minimalClient(config, 40000);
    await raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic lifecycle', version: '1' } }); raw.notify('notifications/initialized');
    await cdp('Debugger.enable');
    await cdp('Debugger.pause');
    let timed;
    try {
      // Pause the real renderer, not a replacement business handler. Native admission and timeout stay live.
      const requests = Array.from({ length: 16 }, () => raw.request('ping'));
      const full = await raw.request('ping');
      check('native in-flight request limit rejects request 17 while renderer is unavailable', full.error?.message === 'Request budget exceeded');
      timed = await Promise.all(requests);
      check('renderer unavailability returns unknown rather than failed or cancelled business', timed.every(r => r.error?.message === 'Application response unknown; query original operation'));
    } finally { await cdp('Debugger.resume'); await cdp('Debugger.disable'); }
    check('renderer resumes and protocol remains usable after native timeout', !!(await raw.request('ping')).result);
    await raw.close(); raw = null;
    raw = minimalClient(config);
    let oversized = false;
    try { await raw.request('ping', { synthetic: 'x'.repeat(1024 * 1024) }); } catch (e) { oversized = String(e).includes('bridge exited'); }
    check('oversized frame exits bridge without forwarding to the application', oversized);
    await raw.close(); raw = null;
    // Endpoint is an instance selector. Stopping it must never launch or choose a default application.
    await click('停止连接并撤销授权');
    raw = minimalClient(config);
    let stopped = false;
    try { await raw.request('initialize', {}); } catch (e) { stopped = String(e).includes('bridge exited'); }
    check('stopped endpoint fails promptly without starting an application', stopped);
    await raw.close(); raw = null;
    await click('启用本地 MCP 连接');
    await until(`!!document.querySelector('textarea[readonly]')`);
    const next = JSON.parse(await evaluate(`document.querySelector('textarea[readonly]').value`));
    check('repeated enable uses a new instance endpoint', next.args[1] !== config.args[1]);
    raw = minimalClient(next);
    check('fresh endpoint supports a new initialize after stop and restart', (await raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic restart', version: '1' } })).result?.protocolVersion === '2025-06-18');
    raw.notify('notifications/initialized');
    check('service restart does not restore old grants', (await raw.request('tools/call', { name: 'scope_get', arguments: {} })).result.structuredContent.error?.code === 'permission_denied');
    await raw.close(); raw = null;
    await click('停止连接并撤销授权'); await click('关闭面板');
    save('lifecycle-mcp-summary', { passed: checks.length, failed: 0, timedOutRequests: timed.length });
  } else if (phase !== 'features') {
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
  } else {
  check('unapproved client cannot list any content', (await tool('notes_list', { projectId: null })).error?.code === 'permission_denied');
  await evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
  await click('授权此连接');
  const source = '# MCP synthetic 🧩  \r\né\r\n```unknown\r\nraw\r\n```\r\n', operationId = crypto.randomUUID();
  const created = await tool('notes_create', { projectId: null, operationId, title: 'MCP synthetic', source });
  check('create persists with original operation receipt', created.state === 'committed' && created.revision === 1 && created.noteId === operationId);
  const replay = await tool('notes_create', { projectId: null, operationId, title: 'MCP synthetic', source });
  check('same create returns original receipt', replay.correlationId === created.correlationId && replay.noteId === created.noteId);
  check('operationId cannot be reused for different arguments', (await tool('notes_create', { projectId: null, operationId, title: 'different', source })).error?.code === 'operation_mismatch');
  const scope = { projectId: null, noteId: created.noteId };
  const principalId = await evaluate(`[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select').options[1].value`);
  save('mcp-persistent-intents', { principalId, create: { projectId: null, operationId, title: 'MCP synthetic', source }, created });
  check('scope discovery reveals only the authorized project and actions', (await tool('scope_get', {})).data.scope?.projectId === null);
  await click('关闭面板');
  const opened = await tool('notes_open', scope);
  check('open returns real session identity', !!opened.sessionId && opened.localVersion === 0);
  await until(`!!document.querySelector('.cm-content')`);
  const draft = await tool('notes_read', { ...scope, source: 'draft' });
  check('draft source retains CRLF combining chars trailing spaces and unknown syntax', draft.data.source === source);
  const patchArgs = { ...scope, operationId: crypto.randomUUID(), sessionId: opened.sessionId, localVersion: 0, expectedRevision: 1, patches: [{ from: 2, to: 5, expected: 'MCP', insert: 'SDK' }] };
  const edited = await tool('notes_patch', patchArgs);
  check('patch modifies draft and UI without claiming persisted commit', edited.state === 'draft_applied' && edited.localVersion === 1);
  const committed = await tool('notes_save', { ...scope, operationId: crypto.randomUUID(), sessionId: opened.sessionId, localVersion: 1, expectedRevision: 1 });
  check('save verifies original persistent transaction receipt', committed.state === 'committed' && committed.data.receipt?.revision === 2);
  check('UI text synchronised after external patch', (await evaluate(`document.querySelector('.cm-content').textContent`)).includes('SDK synthetic'));
  check('stale local patch is rejected', (await tool('notes_patch', { ...patchArgs, operationId: crypto.randomUUID() })).state === 'conflict');
  const saved = await tool('notes_read', { ...scope, source: 'saved' });
  check('re-read repository verifies exact source', saved.data.source === source.replace('MCP', 'SDK'));
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, modifiers: 2 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, modifiers: 2 });
  await until(`!document.querySelector('.cm-content')`);
  const reopened = await tool('notes_open', scope);
  check('close and reopen establishes a fresh session over persisted revision', reopened.sessionId !== opened.sessionId && reopened.revision === 2 && reopened.localVersion === 0);
  check('reopened draft equals persisted source', (await tool('notes_read', { ...scope, source: 'draft' })).data.source === source.replace('MCP', 'SDK'));
  raw = minimalClient(config);
  check('independent minimal client gets explicit modern-lifecycle fallback', (await raw.request('server/discover', {})).error?.code === -32601);
  const negotiated = await raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'independent-minimal', version: '1' } });
  check('independent minimal client negotiates the pinned version', negotiated.result?.protocolVersion === '2025-06-18');
  raw.notify('notifications/initialized');
  const rawTool = async (name, args) => {
    const m = await raw.request('tools/call', { name, arguments: args });
    if (!m.result?.structuredContent) throw Error('minimal call did not return structured result');
    return m.result.structuredContent;
  };
  check('second external process begins without inherited authorization', (await rawTool('notes_list', { projectId: null })).error?.code === 'permission_denied');
  await click('AI 与外部连接');
  await evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
  await evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
  await click('关闭面板');
  const concurrent = { ...scope, sessionId: reopened.sessionId, expectedRevision: 2, localVersion: 0, patches: [{ from: 2, to: 5, expected: 'SDK', insert: 'DUO' }] };
  check('first client changes the shared session', (await tool('notes_patch', { ...concurrent, operationId: crypto.randomUUID() })).state === 'draft_applied');
  check('second client stale snapshot conflicts without relocating', (await rawTool('notes_patch', { ...concurrent, operationId: crypto.randomUUID() })).state === 'conflict');
  check('first client can commit original new snapshot', (await tool('notes_save', { ...scope, sessionId: reopened.sessionId, expectedRevision: 2, localVersion: 1, operationId: crypto.randomUUID() })).state === 'committed');
  check('second client reads the committed shared result', (await rawTool('notes_read', { ...scope, source: 'saved' })).data.source === source.replace('MCP', 'DUO'));
  // A legacy record is a test fixture only. Formal external APIs never expose SQL or create a second writer.
  const legacyId = crypto.randomUUID(), legacy = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Synthetic legacy', marks: [{ type: 'bold' }] }] }] };
  const legacyRequest = { kind: 'create', id: legacyId, projectId: null, title: 'Synthetic legacy fixture', content: JSON.stringify(legacy), text: 'Synthetic legacy' };
  await invoke('plugin:sql|execute', { db: 'sqlite:mosaicmind.db', query: 'INSERT INTO note_commit_envelopes(operation_id,request_json) VALUES($1,$2)', values: [legacyId, JSON.stringify(legacyRequest)] });
  const legacyOpen = await tool('notes_open', { projectId: null, noteId: legacyId }), copyOperation = crypto.randomUUID();
  const copyArgs = { projectId: null, noteId: legacyId, sessionId: legacyOpen.sessionId, localVersion: legacyOpen.localVersion, expectedRevision: legacyOpen.revision, operationId: copyOperation };
  check('lossy-copy request returns awaiting_user without a write', (await tool('notes_markdown_copy', copyArgs)).state === 'awaiting_user');
  check('model cannot supply confirmation', (await tool('notes_markdown_copy', { ...copyArgs, confirmed: true })).error?.code === 'invalid_arguments');
  await click('AI 与外部连接'); await click('确认有损转换并继续原操作');
  let copied;
  for (let i = 0; i < 100; i++) { copied = await tool('operations_get', { projectId: null, operationId: copyOperation }); if (['committed','failed','cancelled','conflict','unknown'].includes(copied.state)) break; await wait(30); }
  check('trusted UI continues original operation to a committed new object', copied.state === 'committed' && copied.noteId === copyOperation);
  const original = await invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT content_json,revision FROM notes WHERE id=$1', values: [legacyId] });
  check('lossy-copy original legacy bytes and revision remain intact', original[0].content_json === JSON.stringify(legacy) && original[0].revision === 1);
  check('copy is a real Markdown document', (await tool('notes_read', { projectId: null, noteId: copied.noteId, source: 'saved' })).data.source.includes('Synthetic legacy'));
  // Real notifications travel through the same external pipe while the async read/admission is in flight.
  const heldQuery = raw.request('tools/call', { name: 'notes_list', arguments: { projectId: null, query: 'CANCEL_SYNTHETIC' } });
  raw.notify('notifications/cancelled', { requestId: heldQuery.requestId, reason: 'synthetic cancellation' });
  const cancelledId = crypto.randomUUID();
  const queuedCreate = raw.request('tools/call', { name: 'notes_create', arguments: { projectId: null, operationId: cancelledId, title: 'cancelled synthetic', source: '' } });
  raw.notify('notifications/cancelled', { requestId: queuedCreate.requestId });
  check('real external cancelled notification reaches a running read', (await heldQuery).result.structuredContent.state==='cancelled');
  check('real external cancellation prevents a queued write', (await queuedCreate).result.structuredContent.state==='cancelled');
  check('cancelled queued write has no physical note', !(await invoke('plugin:sql|select', { db:'sqlite:mosaicmind.db', query:'SELECT id FROM notes WHERE id=$1',values:[cancelledId]})).length);
  save('mcp-persistent-intents', { ...read('mcp-persistent-intents'), copyOperation });
  check('persistent task list contains original operations', (await tool('operations_list', { projectId: null })).data.operations.some(r => r.operationId === operationId));
  save('mcp-minimal-client', { transcript: raw.transcript, stderr: raw.stderr() });
  await raw.close(); raw = null;
  // Reconnect the independent process; neither self-reported name nor original operationId inherits authority.
  raw = minimalClient(config);
  await raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'independent-minimal', version: '1' } }); raw.notify('notifications/initialized');
  const reconnectTool = async (name, args) => (await raw.request('tools/call', { name, arguments: args })).result.structuredContent;
  check('reconnection cannot query old task without authorization', (await reconnectTool('operations_get', { projectId: null, operationId })).error?.code === 'permission_denied');
  await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value=${JSON.stringify(principalId)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
  check('explicit trusted reauthorization restores original receipt across connections', (await reconnectTool('operations_get', { projectId: null, operationId })).correlationId === created.correlationId);
  await raw.close(); raw = null;
  const hostResults = [];
  for (const kind of ['codex', 'harness']) {
    if (!await evaluate(`!!(${button('关闭面板')})`)) await click('AI 与外部连接');
    let host;
    try {
      host = kind === 'codex' ? await codexHost(config, out) : await harnessHost(config, process.env.MOSAICMIND_MCP_HARNESS_RUNTIME, process.env.MOSAICMIND_MCP_HOST_NODE);
      save(kind + '-status', host.status);
      const denied = await host.tool('notes_list', { projectId: null });
      check(kind + ' business call starts without inherited authorization', denied.error?.code === 'permission_denied' || !!denied.harnessError);
      await evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
      await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value='';e.dispatchEvent(new Event('change',{bubbles:true}));}`);
      await evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
      const hostArgs = { projectId: null, operationId: crypto.randomUUID(), title: kind + ' synthetic', source: '# ' + kind + ' 🧩  \r\né\r\n' };
      const made = await host.tool('notes_create', hostArgs);
      check(kind + ' actual host persists a synthetic note', made.state === 'committed');
      await click('关闭面板');
      const opened = await host.tool('notes_open', { projectId: null, noteId: made.noteId });
      const edited = await host.tool('notes_patch', { projectId: null, noteId: made.noteId, sessionId: opened.sessionId, localVersion: opened.localVersion, expectedRevision: opened.revision, operationId: crypto.randomUUID(), patches: [{ from: 2, to: 2, expected: '', insert: 'verified ' }] });
      check(kind + ' host patch synchronizes UI draft', edited.state === 'draft_applied' && (await evaluate(`document.querySelector('.cm-content')?.textContent`)).includes('verified'));
      const saved = await host.tool('notes_save', { projectId: null, noteId: made.noteId, sessionId: opened.sessionId, localVersion: edited.localVersion, expectedRevision: opened.revision, operationId: crypto.randomUUID() });
      check(kind + ' host original save and saved read verify real business', saved.state === 'committed' && (await host.tool('notes_read', { projectId: null, noteId: made.noteId, source: 'saved' })).data.source === hostArgs.source.replace('# ', '# verified '));
      check(kind + ' host discovers its current explicit scope', (await host.tool('scope_get', {})).data.scope.projectId === null);
      check(kind + ' host queries and paginates its original operations', (await host.tool('operations_list', { projectId: null })).data.operations.some(t => t.operationId === hostArgs.operationId));
      check(kind + ' host retries a committed identity with the original receipt', (await host.tool('operations_retry', { projectId: null, operationId: hostArgs.operationId })).correlationId === made.correlationId);
      check(kind + ' host cancellation after commit preserves the original result', (await host.tool('operations_cancel', { projectId: null, operationId: hostArgs.operationId })).state === 'committed');
      check(kind + ' host stale patch conflicts without relocation', (await host.tool('notes_patch', { projectId: null, noteId: made.noteId, sessionId: opened.sessionId, localVersion: opened.localVersion, expectedRevision: opened.revision, operationId: crypto.randomUUID(), patches: [{ from: 2, to: 2, expected: '', insert: 'stale' }] })).state === 'conflict');
      const legacySession = await host.tool('notes_open', { projectId: null, noteId: legacyId });
      const conversion = { projectId: null, noteId: legacyId, sessionId: legacySession.sessionId, localVersion: legacySession.localVersion, expectedRevision: legacySession.revision, operationId: crypto.randomUUID() };
      check(kind + ' host obtains a real durable pending confirmation', (await host.tool('notes_markdown_copy', conversion)).state === 'awaiting_user');
      check(kind + ' host cancels the original pending task', (await host.tool('operations_cancel', { projectId: null, operationId: conversion.operationId })).state === 'cancelled');
      check(kind + ' host retry never resurrects a cancelled confirmation', (await host.tool('operations_retry', { projectId: null, operationId: conversion.operationId })).state === 'cancelled');
      const copyNoteId = crypto.randomUUID();
      check(kind + ' host starts a separate reviewed conversion', (await host.tool('notes_markdown_copy', { ...conversion, operationId: copyNoteId })).state === 'awaiting_user');
      await click('AI 与外部连接'); await click('确认有损转换并继续原操作');
      let copied;
      for(let i=0;i<100;i++){copied=await host.tool('operations_get',{projectId:null,operationId:copyNoteId});if(['committed','failed','cancelled','conflict','unknown'].includes(copied.state))break;await wait(30);}
      check(kind + ' trusted UI continues the same host operation', copied.state === 'committed' && copied.noteId === copyNoteId);
      hostResults.push({ kind, passed: true, noteId: made.noteId, copyNoteId, source: hostArgs.source.replace('# ', '# verified '), status: kind === 'codex' ? 'app-server MCP call' : 'Cordis native ToolRuntime' });
      await click('关闭面板');
      await click('AI 与外部连接');
    } catch (error) {
      hostResults.push({ kind, passed: false, error: String(error), stderr: host?.stderr() });
      save(kind + '-failure', { error: String(error), stderr: host?.stderr() });
    } finally { if (host) { save(kind + '-events', { events: host.events, stderr: host.stderr() }); await host.close(); } }
  }
  save('mcp-host-results', hostResults);
  if (!await evaluate(`!!(${button('关闭面板')})`)) await click('AI 与外部连接');
  await click('撤销授权');
  check('revocation prevents cached result disclosure', (await tool('notes_create', { projectId: null, operationId, title: 'MCP synthetic', source })).error?.code === 'permission_denied');
  // Leave a real fixed confirmation for normal restart and the approved-before-commit crash phase.
  const pendingOperation = crypto.randomUUID();
  // The original SDK connection was deliberately revoked above; explicitly reauthorise the same subject.
  await evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
  await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value=${JSON.stringify(principalId)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await click('授权此连接');
  await click('关闭面板');
  const currentLegacy = await tool('notes_open', { projectId: null, noteId: legacyId });
  const awaiting = await tool('notes_markdown_copy', { projectId: null, noteId: legacyId, operationId: pendingOperation, sessionId: currentLegacy.sessionId, localVersion: currentLegacy.localVersion, expectedRevision: currentLegacy.revision });
  check('real pending fixed conversion is retained for the restart matrix', awaiting.state==='awaiting_user');
  save('mcp-persistent-intents', {...read('mcp-persistent-intents'),pendingOperation,legacyId});
  await click('AI 与外部连接');
  await until(`!!document.querySelector('section[aria-label="待确认操作"]')`);
  await evaluate(`document.querySelector('section[aria-label="待确认操作"]').scrollIntoView({block:'center'})`);
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out,'pending-confirmation.png'),Buffer.from(screenshot.data,'base64'));
  await click('停止连接并撤销授权');
  save('mcp-stderr', { stderr });
  await click('关闭面板');
  save('mcp-summary', { passed: checks.filter(c=>c.passed).length, failed: checks.filter(c=>!c.passed).length, unverifiedHosts: hostResults.filter(h=>!h.passed).length, limitations: ['Host-specific results are recorded separately; no model turn or real credential used', 'UI consent automated on synthetic data; not a human usability or screen-reader test', 'Stage 1 not fully accepted; see host-results and current verification report'] });
  if (hostResults.some(h => !h.passed)) throw Error('Required real host verification incomplete; inspect mcp-host-results.json');
  }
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
