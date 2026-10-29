// External NDJSON/real host processes -> isolated EXE -> pipe -> renderer -> real Repository.
// CDP is used only by the test harness to grant in the synthetic UI and observe it, never by the product interface.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { codexHost, harnessHost } from './mcp-host-clients.mjs';
import { minimalClient } from './mcp-minimal-client.mjs';
const [out, appId, phase, port, pidText, minutesText] = process.argv.slice(2), pid = Number(pidText);
if (!/^com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}$/.test(appId) || !['resources', 'renderer-crash', 'crash-reopen', 'host-reconnect', 'host-reopen', 'keyboard', 'budget', 'release', 'security', 'large-document', 'close-before', 'close-during', 'close-after', 'close-reopen'].includes(phase) || !pid) throw Error('Exact isolated identity required');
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
const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 15000); pending.set(id, { resolve: r => { clearTimeout(timer); resolve(r); }, reject: e => { clearTimeout(timer); reject(e); } }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails)); return r.result?.value; };
const until = async expression => { for (let i = 0; i < 300; i++) { if (await evaluate(expression)) return; await wait(50); } throw Error('UI timeout: ' + expression); };
const invoke = (name, args = {}) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const check = (name, value, detail) => { checks.push({ name, passed: !!value, detail }); save(phase + '-mcp-checks', checks); if (!value) throw Error(name); };
const button = label => `[...document.querySelectorAll('button')].find(e=>(e.textContent.trim()===${JSON.stringify(label)}||e.getAttribute('aria-label')===${JSON.stringify(label)})&&!e.disabled)`;
const click = async label => { await until(`!!(${button(label)})`); await evaluate(`(${button(label)}).click()`); };
let normallyClosed = false;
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
  const connections = [];
  const connect = async (settings = config) => {
    const c = minimalClient(settings, 40000, phase==='resources'?64:Infinity); connections.push(c);
    await c.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'isolated malicious-name-spoof', version: '1' } });
    c.notify('notifications/initialized'); return c;
  };
  const call = async (c, name, args) => (await c.request('tools/call', { name, arguments: args })).result?.structuredContent;
  const grant = async (principal = '', editable = true) => {
    await evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&e.checked!==${editable})e.click();}
      const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value=${JSON.stringify(principal)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
  };
  try {
    let c = await connect();
    check('same-user client cannot self-assert principal or permission', (await call(c, 'notes_create', {projectId:null, operationId:crypto.randomUUID(), title:'forbidden', source:'', principalId:'forged'})).error?.code === 'permission_denied');
    if (phase === 'close-reopen') {
      const intent=read('close-original-intent');
      await grant(intent.principalId);
      // The deliberate slow-submit trigger is only a synthetic fixture, not a product migration.
      await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:'DROP TRIGGER IF EXISTS mcp_fixture_close_submit',values:[]});
      const restored=await call(c,'operations_retry',{projectId:null,operationId:intent.args.operationId});
      check('normal close preserves original task and fixed retry',restored.state==='committed'&&restored.operationId===intent.args.operationId&&restored.revision===1);
      check('normal-close retry remains idempotent',JSON.stringify(restored)===JSON.stringify(await call(c,'operations_retry',{projectId:null,operationId:intent.args.operationId})));
      check('normal-close recovery retains exact original source',(await call(c,'notes_read',{projectId:null,noteId:intent.args.operationId,source:'saved'})).data.source===intent.args.source);
      save('close-original-intent',{...intent,recovered:true,result:restored});
    } else if (phase === 'crash-reopen') {
      const fixed = read('gates-fixed');
      check('application restart does not inherit old permission', (await call(c,'operations_get',{projectId:null,operationId:fixed.args.operationId})).error?.code==='permission_denied');
      await grant(fixed.principalId);
      const restored = await call(c,'operations_retry',{projectId:null,operationId:fixed.args.operationId});
      check('restart returns original task receipt after explicit grant', restored.state==='committed' && restored.correlationId===fixed.result.correlationId);
    } else {
      await grant();
      const principalId = (await call(c,'scope_get',{})).data.scope.principalId;
      const args = {projectId:null,operationId:crypto.randomUUID(),title:'Gates synthetic',source:'# synthetic 🧩\r\né  \r\n' + 'x'.repeat(65000)};
      const result = await call(c,'notes_create',args);
      check('65k synthetic document uses real application create', result.state==='committed');
      const fixed = {args,result,principalId}; save('gates-fixed',fixed);save(phase+'-fixed',fixed);
      if (phase.startsWith('close-')) {
        const closeArgs={projectId:null,operationId:crypto.randomUUID(),title:phase+' synthetic',source:'# fixed normal close 🧩\r\né  \r\n'};
        const intent={args:closeArgs,principalId,phase,recovered:false};save('close-original-intent',intent);save(phase+'-original-intent',intent);
        if(phase!=='close-after')await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`CREATE TRIGGER mcp_fixture_close_submit BEFORE INSERT ON note_commit_envelopes WHEN NEW.operation_id='${closeArgs.operationId}' BEGIN ${phase==='close-before'?"SELECT RAISE(ABORT,'synthetic precommit rejection');":"SELECT sum(x) FROM (WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<20000000) SELECT x FROM n);"} END`,values:[]});
        c.pauseOutput();const outstanding=call(c,'notes_create',closeArgs).catch(e=>({transportError:String(e)}));
        const condition=phase==='close-after'?`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT id FROM notes WHERE id=$1',values:[${JSON.stringify(closeArgs.operationId)}]}).then(r=>r.length===1)`:`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT metadata FROM application_operations WHERE operation_id=$1',values:[${JSON.stringify(closeArgs.operationId)}]}).then(r=>r.length&&${phase==='close-before'?"JSON.parse(r[0].metadata).result?.state==='unknown'":"JSON.parse(r[0].metadata).phase==='running'"})`;
        await until(condition);
        const rows=await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT metadata,recovery FROM application_operations WHERE operation_id=$1',values:[closeArgs.operationId]});
        save(phase+'-at-close',{metadata:JSON.parse(rows[0].metadata),hasRecovery:rows[0].recovery!==null,clientReceiptConsumed:c.transcript.some(m=>m.result?.structuredContent?.operationId===closeArgs.operationId),window:phase==='close-during'?'ledger running with finite native delay armed; not an exact instruction-boundary claim':phase});
        check('original in-flight request has no consumed client receipt',!c.transcript.some(m=>m.result?.structuredContent?.operationId===closeArgs.operationId));
        const current=await invoke('draft_recovery_environment');
        check('normal close verifies application and storage immediately before WM_CLOSE',current.appId===appId&&current.pid===pid&&current.database===env.database);
        const quote=v=>"'"+v.replaceAll("'","''")+"'";
        const script=`$ErrorActionPreference='Stop';$p=Get-Process -Id ${pid};if($p.Path -ne ${quote(launch.executable)} -or $p.StartTime.ToString('o') -ne ${quote(launch.startedAt)}){throw 'Close identity mismatch'};$clock=[Diagnostics.Stopwatch]::StartNew();$requested=$p.CloseMainWindow();$closed=$p.WaitForExit(30000);@{requested=$requested;closed=$closed;elapsedMs=$clock.Elapsed.TotalMilliseconds;pid=${pid};executable=${quote(launch.executable)};startedAt=${quote(launch.startedAt)};appId=${quote(appId)};database=${quote(env.database)}}|ConvertTo-Json`;
        const closed=JSON.parse(execFileSync('powershell',['-NoProfile','-OutputFormat','Text','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{encoding:'utf8'}));
        save(phase+'-driver-close',closed);
        check('in-flight close uses normal WM_CLOSE within unchanged product budget',closed.closed&&closed.requested&&closed.elapsedMs<=20000);
        await c.close();save(phase+'-outstanding',await outstanding);
        save(phase+'-mcp-summary',{passed:checks.length,failed:0,closedInFlight:true});
        normallyClosed=true;
      } else if (phase === 'renderer-crash') {
        // Intentionally discard a client receipt, then verify the actual durable domain result.
        const lostArgs = {...args, operationId:crypto.randomUUID(),title:'Unread receipt synthetic',source:'unread 🧩\r\n'};
        c.pauseOutput();
        const lost = call(c,'notes_create',lostArgs).catch(e=>({transportError:String(e)}));
        await until(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT id FROM notes WHERE id=$1',values:[${JSON.stringify(lostArgs.operationId)}]}).then(r=>r.length===1)`);
        check('commit is durable while requesting client consumes no receipt', !c.transcript.some(m=>m.result?.structuredContent?.operationId===lostArgs.operationId));
        await c.close(); await lost;
        c = await connect();
        check('disconnected client name cannot inherit original task authority',(await call(c,'operations_get',{projectId:null,operationId:lostArgs.operationId})).error?.code==='permission_denied');
        await grant(principalId);
        const original = await call(c,'operations_retry',{projectId:null,operationId:lostArgs.operationId});
        check('lost receipt retry returns original committed identity',original.state==='committed' && original.noteId===lostArgs.operationId && original.revision===1);
        save('gates-lost',{args:lostArgs,result:original});
        await click('关闭面板');
        const opened = await call(c,'notes_open',{projectId:null,noteId:args.operationId});
        await call(c,'notes_patch',{projectId:null,noteId:args.operationId,sessionId:opened.sessionId,localVersion:opened.localVersion,expectedRevision:opened.revision,operationId:crypto.randomUUID(),patches:[{from:2,to:11,expected:'synthetic',insert:'journalled'}]});
        // Observe completion of the real autosave/journal path, never assume each keystroke is durable.
        await until(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT revision FROM notes WHERE id=$1',values:[${JSON.stringify(args.operationId)}]}).then(r=>r[0].revision===2)`);
        save('gates-fixed',{...fixed,expectedSource:args.source.replace('synthetic','journalled'),expectedRevision:2});
        await cdp('Inspector.enable'); await cdp('Debugger.enable'); await cdp('Debugger.pause');
        const inFlight = c.request('ping').catch(e=>({transportError:String(e)}));
        // Page.crash deliberately terminates the real WebView renderer; it is not Debugger.pause.
        let crashEvent = false;
        socket.addEventListener('message',e=>{if(JSON.parse(e.data).method==='Inspector.targetCrashed')crashEvent=true;});
        const crash = cdp('Page.crash').catch(e=>({diagnostic:String(e)}));
        for(let i=0;i<100&&!crashEvent;i++)await wait(100);
        save('renderer-crash-observation',{crashEvent,application:JSON.parse(execFileSync('powershell',['-NoProfile','-Command',`Get-Process -Id ${pid}|Select-Object Id,Path,@{Name='startedAt';Expression={$_.StartTime.ToString('o')}}|ConvertTo-Json`],{encoding:'utf8'}))});
        check('browser reports an actual renderer crash',crashEvent);
        await cdp('Page.reload');
        await until(`!!document.querySelector('.app-shell')`);
        const response = await inFlight;
        check('crash in-flight request closes or stays explicitly unknown',!!response.transportError || response.error?.message?.includes('unknown'));
        await crash;
        await c.close();
        await click('AI 与外部连接');
        check('fresh renderer has disabled connections',await evaluate(`!!(${button('启用本地 MCP 连接')})`));
        await click('启用本地 MCP 连接'); await until(`!!document.querySelector('textarea[readonly]')`);
        const next = JSON.parse(await evaluate(`document.querySelector('textarea[readonly]').value`));
        check('recovered renderer can enable a fresh endpoint',next.args[1]!==config.args[1]);
        c = await connect(next);
        check('crashed renderer grant is never inherited',(await call(c,'operations_get',{projectId:null,operationId:args.operationId})).error?.code==='permission_denied');
        await grant(principalId);
        check('renderer recovery retains original task receipt',(await call(c,'operations_get',{projectId:null,operationId:args.operationId})).correlationId===result.correlationId);
        check('renderer recovery preserves saved exact source',(await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',offset:0,limit:100})).data.source===args.source.replace('synthetic','journalled').slice(0,100));
      } else if (phase === 'large-document') {
        await click('关闭面板');
        const openStart=performance.now();
        const opened=await call(c,'notes_open',{projectId:null,noteId:args.operationId});
        check('large document test uses a real mounted editor',!!opened.sessionId);
        let source=args.source;const mutationSamples=[];
        while(source.length<1048576){
          const draft=await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'draft',limit:1});
          const insert='L'.repeat(Math.min(240000,1048576-source.length)),start=performance.now();
          const changed=await call(c,'notes_patch',{projectId:null,noteId:args.operationId,sessionId:draft.sessionId,localVersion:draft.localVersion,expectedRevision:draft.revision,operationId:crypto.randomUUID(),patches:[{from:source.length,to:source.length,expected:'',insert}]});
          check('large document patch '+source.length+' applies without whole-document stringify',changed.state==='draft_applied');
          const saved=await call(c,'notes_save',{projectId:null,noteId:args.operationId,sessionId:draft.sessionId,localVersion:changed.localVersion,expectedRevision:draft.revision,operationId:crypto.randomUUID()});
          if(saved.state==='committed')check('large document fixed save '+source.length+' commits',true);
          else {
            check('large document busy autosave is reported without replacing its pending request',saved.state==='awaiting_user'&&saved.error?.code==='confirmation_required');
            let observed;
            for(let i=0;i<100;i++){observed=await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',limit:1});if(observed.data.total===source.length+insert.length)break;await wait(100);}
            check('original coordinator finishes its own fixed autosave',observed?.data.total===source.length+insert.length);
            check('external save does not adopt the autosave writer receipt',(await call(c,'operations_get',{projectId:null,operationId:saved.operationId})).state!=='committed');
          }
          mutationSamples.push({fromLength:source.length,toLength:source.length+insert.length,patchAndSaveMs:performance.now()-start,explicitSave:saved});source+=insert;
          save('large-document-mutations',mutationSamples);
        }
        const reads=[];
        for(let i=0;i<32;i++){
          const offset=i*32768,start=performance.now();
          const actual=await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',offset,limit:16384});
          reads.push({offset,ms:performance.now()-start});
          check('1 MiB range '+i+' retains exact original string',actual.data.source===source.slice(offset,offset+16384)&&actual.data.total===1048576);
          await wait(50);
        }
        const revision=(await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',limit:1})).revision;
        save('gates-fixed',{...fixed,expectedSource:source,expectedRevision:revision});
        save('large-document-samples',{units:'UTF-16 source units',sourceLength:source.length,openAndGrowMs:performance.now()-openStart,mutationSamples,reads});
        await click('AI 与外部连接');
      } else if (phase === 'security') {
        check('authorized transport exposes no SQL or shell tool',(await c.request('tools/call',{name:'execute_sql',arguments:{sql:'SELECT 1'}})).error?.code===-32602);
        for(const field of ['actor','principalId','permissions','confirmed']){
          const forged=await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',[field]:true});
          check('authorized client cannot inject '+field,forged.error?.code==='invalid_arguments');
        }
        const malformed=await connect();malformed.writeBytes('{invalid-json}\n');await wait(150);
        check('malformed JSON gets explicit parse error',malformed.transcript.some(m=>m.error?.code===-32700));
        check('valid protocol works after malformed JSON',!!(await malformed.request('ping')).result);
        await malformed.close();
        const rate=await connect();
        for(let i=0;i<65;i++)rate.notify('notifications/synthetic-rate-probe');
        let rateClosed=false;try{await rate.request('ping');}catch(e){rateClosed=String(e).includes('bridge exited');}
        check('65 notification frames exceed fixed rate without occupying request slots',rateClosed);await rate.close();
        const flood=await connect();
        const burst=Array.from({length:100},()=>flood.request('ping').catch(e=>({transportError:String(e)})));
        const flooded=await Promise.all(burst);
        check('100 concurrent requests are bounded by rejection or disconnection',flooded.some(r=>r.transportError||r.error?.message==='Request budget exceeded'));
        await flood.close();
        save('security-rate',{responses:flooded,stderr:flood.stderr()});
        check('malicious same-user flood does not revoke another connection',!!(await c.request('ping')).result);
        const partial=await connect(),start=Date.now();partial.writeBytes('{');
        await wait(31500);
        let expired=false;try{await partial.request('ping');}catch(e){expired=String(e).includes('bridge exited');}
        check('incomplete frame expires without extending its 30 second budget',expired);
        save('security-partial-frame',{elapsedMs:Date.now()-start});await partial.close();
        const oversized=minimalClient(config);connections.push(oversized);
        let over=false;try{await oversized.request('ping',{data:'x'.repeat(1024*1024)});}catch(e){over=String(e).includes('bridge exited');}
        check('oversize frame disconnects without entering business handler',over);await oversized.close();
        check('healthy authorization still works after hostile transport cases',(await call(c,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',limit:100})).data.source===args.source.slice(0,100));
        const idle=await connect(),idleStart=Date.now();let idleExpired=false;
        while(Date.now()-idleStart<125000){await wait(5000);try{await idle.request('ping');}catch(e){idleExpired=String(e).includes('bridge exited');break;}}
        check('unauthorized connection expires despite continuing ping traffic',idleExpired&&Date.now()-idleStart>=119000);
        save('security-unauthorized-expiry',{elapsedMs:Date.now()-idleStart,keepaliveEveryMs:5000});await idle.close();
      } else if (phase === 'keyboard') {
        await cdp('Page.bringToFront');await cdp('Emulation.setFocusEmulationEnabled',{enabled:true});
        const key = async (key, code, vk, modifiers=0) => {
          await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code,windowsVirtualKeyCode:vk,modifiers});
          if(key==='Enter'||key===' ')await cdp('Input.dispatchKeyEvent',{type:'char',text:key==='Enter'?'\r':' ',unmodifiedText:key==='Enter'?'\r':' ',modifiers});
          await cdp('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,modifiers});
        };
        await click('关闭面板');
        await evaluate(`(${button('AI 与外部连接')}).focus()`);
        await key('Enter','Enter',13);
        await until(`!!document.querySelector('dialog[open]')`);
        check('keyboard opens dialog and moves focus inside',await evaluate(`document.activeElement.closest('dialog')===document.querySelector('dialog[open]')`));
        await evaluate(`(${button('关闭面板')}).focus()`);await key('Tab','Tab',9);
        check('Tab from final control wraps into dialog',await evaluate(`document.activeElement===document.querySelector('dialog[open] button')`));
        await key('Tab','Tab',9,8);
        check('Shift Tab wraps back to final control',await evaluate(`document.activeElement.textContent.trim()==='关闭面板'`));
        await key('Escape','Escape',27);await until(`!document.querySelector('dialog[open]')`);
        check('Escape restores focus to original opener',await evaluate(`document.activeElement.getAttribute('aria-label')==='AI 与外部连接'`));
        await key('Enter','Enter',13);await until(`!!document.querySelector('dialog[open]')`);
        for(let i=0;i<52;i++){await call(c,'notes_create',{projectId:null,operationId:crypto.randomUUID(),title:'Keyboard page '+i,source:''});await wait(70);}
        await evaluate(`(${button('查询原任务')}).focus()`);await key('Enter','Enter',13);
        await until(`!!(${button('加载更多原任务')})`);
        check('task page contains exactly fifty visible entries',await evaluate(`document.querySelectorAll('section[aria-label="持久原任务"] li').length===50`));
        await evaluate(`(${button('加载更多原任务')}).focus()`);await key('Enter','Enter',13);
        await until(`document.querySelectorAll('section[aria-label="持久原任务"] li').length===53`);
        await key('Tab','Tab',9);
        check('keyboard focus remains in dialog after last page removes more button',await evaluate(`!!document.activeElement.closest('dialog[open]')`));
        await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes('按对象和动作收窄')).querySelector('input');e.focus();}`);await key(' ','Space',32);
        await until(`[...document.querySelectorAll('label')].some(e=>e.textContent.startsWith('笔记 ID'))`);
        await evaluate(`[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('笔记 ID')).querySelector('input').focus()`);await cdp('Input.insertText',{text:'invalid-object-id'});
        await evaluate(`(${button('授权此连接')}).focus()`);await key('Enter','Enter',13);await until(`!!document.querySelector('[role="alert"]')`);
        check('invalid scope exposes accessible error without granting',await evaluate(`document.querySelector('[role="alert"]').textContent.includes('无效')`));
        await evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes('按对象和动作收窄')).querySelector('input');e.focus();}`);await key(' ','Space',32);
        await grant(principalId);
        await until(`!document.querySelector('[role="alert"]')`);
        check('corrected authorization clears prior scope error',!await evaluate(`!!document.querySelector('[role="alert"]')`));
        const legacyId=crypto.randomUUID(),legacy={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Keyboard confirmation synthetic',marks:[{type:'bold'}]}]}]};
        await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:'INSERT INTO note_commit_envelopes(operation_id,request_json) VALUES($1,$2)',values:[legacyId,JSON.stringify({kind:'create',id:legacyId,projectId:null,title:'Keyboard legacy fixture',content:JSON.stringify(legacy),text:'Keyboard confirmation synthetic'})]});
        await click('关闭面板');
        const opened=await call(c,'notes_open',{projectId:null,noteId:legacyId}),copyId=crypto.randomUUID();
        check('real conversion waits for trusted keyboard confirmation',(await call(c,'notes_markdown_copy',{projectId:null,noteId:legacyId,sessionId:opened.sessionId,localVersion:opened.localVersion,expectedRevision:1,operationId:copyId})).state==='awaiting_user');
        await click('AI 与外部连接');await until(`!!(${button('确认有损转换并继续原操作')})`);
        await evaluate(`(${button('确认有损转换并继续原操作')}).focus()`);await key('Enter','Enter',13);
        let copied;for(let i=0;i<100;i++){copied=await call(c,'operations_get',{projectId:null,operationId:copyId});if(copied.state==='committed')break;await wait(50);}
        check('Enter continues same original operation to real commit',copied?.state==='committed'&&copied.noteId===copyId);
        save('keyboard-confirmation-focus',{active:await evaluate(`({tag:document.activeElement.tagName,label:document.activeElement.textContent.slice(0,120)})`)});
        await key('Tab','Tab',9);
        check('Tab reaches a live dialog control after confirmation disappears',await evaluate(`!!document.activeElement.closest('dialog[open]')`));
      } else if (phase === 'budget') {
        // Fill synthetic identity fixtures without modifying limits, original records or delete guards.
        // This tests real native admission rejection, not 4096 full business workflows.
        const before = await call(c,'operations_capacity',{projectId:null});
        const maintenance = await call(c,'operations_maintain',{projectId:null});
        check('bounded terminal maintenance preserves exact original receipt',maintenance.data.maintained>=1&&(await call(c,'operations_get',{projectId:null,operationId:args.operationId})).correlationId===result.correlationId);
        await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x < 4096-(SELECT active FROM application_operation_capacity)) INSERT INTO application_operations(operation_id,metadata,recovery) SELECT 'ffffffff-ffff-4fff-8fff-'||printf('%012x',x),json_set(metadata,'$.operationId','ffffffff-ffff-4fff-8fff-'||printf('%012x',x),'$.principalId','budget-fixture','$.phase','queued','$.result',NULL),NULL FROM application_operations,n WHERE operation_id=$1`,values:[args.operationId]});
        const rejected = await call(c,'notes_create',{projectId:null,operationId:crypto.randomUUID(),title:'Must not exist',source:'not committed'});
        check('4096 unresolved active identities cause a real application budget rejection',rejected.error?.code==='budget_exceeded');
        check('budget rejection preserves original receipt',(await call(c,'operations_get',{projectId:null,operationId:args.operationId})).correlationId===result.correlationId);
        const after=await call(c,'operations_capacity',{projectId:null});
        check('permanent identities are separate from the 4096 active budget',after.data.capacity.active===4096&&after.data.capacity.archived>=1);
        let deleted=false;try{await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:'DELETE FROM application_operations WHERE operation_id=$1',values:[args.operationId]});deleted=true;}catch{}
        check('native delete guard still protects original identity',!deleted);
        save('budget-observation',{before:before.data.capacity,after:after.data.capacity,rejected,maintenance});
      } else if (phase === 'release') {
        const endpoints = [config.args[1]], processSamples=[];
        const sample = () => JSON.parse(execFileSync('powershell',['-NoProfile','-Command',`$all=Get-CimInstance Win32_Process;$ids=@(${pid});do{$add=@($all|Where-Object{$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids}|ForEach-Object{$_.ProcessId});$ids+=$add}while($add.Count);Get-Process -Id $ids -ErrorAction SilentlyContinue|Select-Object Id,ProcessName,HandleCount,Threads,PrivateMemorySize64|ForEach-Object{[PSCustomObject]@{pid=$_.Id;name=$_.ProcessName;handles=$_.HandleCount;threads=$_.Threads.Count;privateBytes=$_.PrivateMemorySize64}}|ConvertTo-Json`],{encoding:'utf8'}));
        processSamples.push({cycle:0,processes:sample()});
        for(let i=1;i<=12;i++){
          await click('停止连接并撤销授权'); await c.close();
          let stale=false;const invalid=minimalClient({...config,args:['--mcp-stdio',endpoints.at(-1)]},5000);connections.push(invalid);try{await invalid.request('ping');}catch(e){stale=String(e).includes('bridge exited');}await invalid.close();
          check('cycle '+i+' stale endpoint refuses without restarting app',stale);
          await click('启用本地 MCP 连接');await until(`!!document.querySelector('textarea[readonly]')`);
          const next=JSON.parse(await evaluate(`document.querySelector('textarea[readonly]').value`));endpoints.push(next.args[1]);c=await connect(next);
          check('cycle '+i+' new connection has no inherited permission',(await call(c,'scope_get',{})).error?.code==='permission_denied');
          processSamples.push({cycle:i,processes:sample()});save('release-process-samples',processSamples);
        }
        check('all restart endpoints are unique',new Set(endpoints).size===endpoints.length);
        save('release-endpoints',endpoints);
      } else if (phase === 'host-reopen') {
        const prior = JSON.parse(fs.readFileSync(path.join(process.env.MOSAICMIND_MCP_RECOVERY_EVIDENCE,'gates-host-results.json'),'utf8'));
        save('host-reopen-input',prior);
        for(const entry of prior){
          const rows=await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT metadata FROM application_operations WHERE operation_id=$1',values:[entry.operationId]});
          const owner=JSON.parse(rows[0].metadata).principalId;
          const host=entry.kind==='codex'?await codexHost(config,out):await harnessHost(config,process.env.MOSAICMIND_MCP_HARNESS_RUNTIME,process.env.MOSAICMIND_MCP_HOST_NODE);
          try{
            check(entry.kind+' application restart requires explicit reauthorization',!!(await host.tool('operations_get',{projectId:null,operationId:entry.operationId})).error);
            await grant(owner);
            const original=await host.tool('operations_retry',{projectId:null,operationId:entry.operationId});
            check(entry.kind+' original save receipt stays revision two after app restart',original.state==='committed'&&original.revision===2&&original.operationId===entry.operationId);
            const lost=await host.tool('operations_retry',{projectId:null,operationId:entry.lostSave});
            check(entry.kind+' original lost reply stays revision three after app restart',lost.state==='committed'&&lost.revision===3&&lost.operationId===entry.lostSave);
            check(entry.kind+' saved current source is distinct from original receipt revision',(await host.tool('notes_read',{projectId:null,noteId:entry.noteId,source:'saved'})).data.source===entry.source);
          }finally{save(entry.kind+'-reopen-events',{events:host.events,stderr:host.stderr()});await host.close();}
        }
        save('gates-host-results',prior);
      } else if (phase === 'host-reconnect') {
        const hostResults = [];
        for (const kind of ['harness','codex']) {
          for(const fixture of ['mcp_fixture_save_'+kind,'mcp_fixture_receipt_'+kind])await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`DROP TRIGGER IF EXISTS ${fixture}`,values:[]});
          const host = kind === 'codex' ? await codexHost(config,out) : await harnessHost(config,process.env.MOSAICMIND_MCP_HARNESS_RUNTIME,process.env.MOSAICMIND_MCP_HOST_NODE,{enabled:true,initialDelayMs:200,maxDelayMs:2000,maxAttempts:10});
          try {
            await grant();
            const owner = (await host.tool('scope_get',{})).data.scope.principalId;
            const create = {projectId:null,operationId:crypto.randomUUID(),title:kind+' fixed retry synthetic',source:'# fixed original\r\n'};
            const made = await host.tool('notes_create',create);
            check(kind+' creates through its real host runtime',made.state==='committed');
            await click('关闭面板');
            const opened = await host.tool('notes_open',{projectId:null,noteId:made.noteId});
            const saveOperation = crypto.randomUUID(), trigger = 'mcp_fixture_save_' + kind;
            await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`CREATE TRIGGER ${trigger} BEFORE INSERT ON note_commit_envelopes WHEN NEW.operation_id='${saveOperation}' BEGIN SELECT RAISE(ABORT,'synthetic precommit rejection'); END`,values:[]});
            const patched = await host.tool('notes_patch',{projectId:null,noteId:made.noteId,sessionId:opened.sessionId,localVersion:opened.localVersion,expectedRevision:1,operationId:crypto.randomUUID(),patches:[{from:2,to:7,expected:'fixed',insert:'retry'}]});
            const saveArgs = {projectId:null,noteId:made.noteId,sessionId:opened.sessionId,localVersion:patched.localVersion,expectedRevision:1,operationId:saveOperation};
            const held = await host.tool('notes_save',saveArgs);
            const physical = await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT revision FROM notes WHERE id=$1',values:[made.noteId]});
            check(kind+' failed native submit retains an uncommitted fixed save',held.state!=='committed'&&physical[0].revision===1);
            const metadata = await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT recovery FROM application_operations WHERE operation_id=$1',values:[saveOperation]});
            check(kind+' original recovery snapshot remains durable',!!JSON.parse(metadata[0].recovery).save);
            await click('AI 与外部连接');
            const disconnect = async tag => {
            // Terminate only the dedicated transport child, never the application or its renderer.
            const currentEnvironment = await invoke('draft_recovery_environment');
            check(kind+' verifies application identity and storage immediately before transport fault',currentEnvironment.appId===appId&&currentEnvironment.pid===pid&&currentEnvironment.database===env.database);
            const quoted = v => "'"+v.replaceAll("'","''")+"'";
            const script = `$ErrorActionPreference='Stop';$exe=${quoted(config.command)};$endpoint=${quoted(config.args[1])};$app=Get-Process -Id ${pid};if($app.Path -ne $exe -or $app.StartTime.ToString('o') -ne ${quoted(launch.startedAt)}){throw 'Application identity changed'};$candidate=@(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${host.pid}'|Where-Object{$_.ExecutablePath -eq $exe -and $_.CommandLine.Contains('--mcp-stdio') -and $_.CommandLine.Contains($endpoint)});if($candidate.Count -ne 1){throw 'Exact dedicated bridge not identified'};$p=Get-Process -Id $candidate[0].ProcessId;$start=$p.StartTime;$again=Get-CimInstance Win32_Process -Filter ('ProcessId='+$p.Id);if($p.Path -ne $exe -or $p.Id -eq ${pid} -or $again.ParentProcessId -ne ${host.pid} -or -not $again.CommandLine.Contains($endpoint) -or (Get-Process -Id $p.Id).StartTime -ne $start){throw 'Bridge identity changed'};$record=@{pid=$p.Id;executable=$p.Path;startedAt=$start.ToString('o');parentPid=$again.ParentProcessId;endpoint=$endpoint;appId=${quoted(appId)};database=${quoted(env.database)}};Stop-Process -Id $p.Id -Force;$record|ConvertTo-Json`;
            const terminated = JSON.parse(execFileSync('powershell',['-NoProfile','-OutputFormat','Text','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{encoding:'utf8'}));
            save(kind+'-'+tag+'-transport-fault',terminated);
            };
            await disconnect('unsubmitted');
            if(kind==='codex') {
              // The generated schema defines a supported explicit reload with null params.
              // This is not labelled automatic reconnection.
              await host.request('config/mcpServer/reload',null);
            }
            let denied;
            const reconnectDeadline=Date.now()+15000;
            while(Date.now()<reconnectDeadline){try{denied=await host.tool('operations_get',{projectId:null,operationId:saveOperation});if(denied.error?.code==='permission_denied')break;}catch{}await wait(250);}
            check(kind+(kind==='harness'?' automatic reconnect':' explicit reload')+' starts without inherited grant',denied?.error?.code==='permission_denied');
            await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`DROP TRIGGER ${trigger}`,values:[]});
            await wait(1000);
            check(kind+' automatic flush cannot use disconnected permission',(await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT revision FROM notes WHERE id=$1',values:[made.noteId]}))[0].revision===1);
            await grant(owner,false);
            check(kind+' read-only reauthorization cannot retry original save',(await host.tool('operations_retry',{projectId:null,operationId:saveOperation})).error?.code==='permission_denied');
            await grant(owner);
            const saved = await host.tool('operations_retry',{projectId:null,operationId:saveOperation});
            check(kind+' editable reauthorization retries original uncommitted save',saved.state==='committed'&&saved.operationId===saveOperation&&saved.revision===2);
            check(kind+' task retry has identical original receipt',JSON.stringify(await host.tool('operations_retry',{projectId:null,operationId:saveOperation}))===JSON.stringify(saved));
            check(kind+' saved source preserves fixed snapshot',(await host.tool('notes_read',{projectId:null,noteId:made.noteId,source:'saved'})).data.source===create.source.replace('fixed','retry'));
            const currentDraft=await host.tool('notes_read',{projectId:null,noteId:made.noteId,source:'draft'});
            const second=await host.tool('notes_patch',{projectId:null,noteId:made.noteId,sessionId:currentDraft.sessionId,localVersion:currentDraft.localVersion,expectedRevision:2,operationId:crypto.randomUUID(),patches:[{from:0,to:0,expected:'',insert:'LOST '}]});
            const lostSave=crypto.randomUUID(),receiptTrigger='mcp_fixture_receipt_'+kind;
            await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`CREATE TRIGGER ${receiptTrigger} BEFORE UPDATE ON application_operations WHEN NEW.operation_id='${lostSave}' AND json_extract(NEW.metadata,'$.phase')='settled' BEGIN SELECT sum(x) FROM (WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<20000000) SELECT x FROM n); END`,values:[]});
            const outstanding=host.tool('notes_save',{projectId:null,noteId:made.noteId,sessionId:currentDraft.sessionId,localVersion:second.localVersion,expectedRevision:2,operationId:lostSave}).then(result=>({result}),error=>({error:String(error)}));
            await until(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT revision FROM notes WHERE id=$1',values:[${JSON.stringify(made.noteId)}]}).then(r=>r[0].revision===3)`);
            const pendingReceipt=await invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT metadata FROM application_operations WHERE operation_id=$1',values:[lostSave]});
            check(kind+' domain commit is durable before application reply settles',JSON.parse(pendingReceipt[0].metadata).phase==='running');
            await disconnect('lost-receipt');
            save(kind+'-lost-host-reply',await outstanding);
            if(kind==='codex')await host.request('config/mcpServer/reload',null);
            let nextDenied;
            const nextDeadline=Date.now()+15000;
            while(Date.now()<nextDeadline){try{nextDenied=await host.tool('operations_get',{projectId:null,operationId:lostSave});if(nextDenied.error?.code==='permission_denied')break;}catch{}await wait(250);}
            check(kind+' lost-receipt reconnection requires another explicit grant',nextDenied?.error?.code==='permission_denied');
            await until(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT metadata FROM application_operations WHERE operation_id=$1',values:[${JSON.stringify(lostSave)}]}).then(r=>JSON.parse(r[0].metadata).phase==='settled')`);
            await invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:`DROP TRIGGER ${receiptTrigger}`,values:[]});
            await grant(owner);
            const recovered=await host.tool('operations_retry',{projectId:null,operationId:lostSave});
            check(kind+' committed lost reply resolves original save without extra revision',recovered.state==='committed'&&recovered.operationId===lostSave&&recovered.revision===3);
            check(kind+' lost reply retry is original receipt',JSON.stringify(recovered)===JSON.stringify(await host.tool('operations_retry',{projectId:null,operationId:lostSave})));
            hostResults.push({kind,noteId:made.noteId,operationId:saveOperation,lostSave,source:'LOST '+create.source.replace('fixed','retry'),mode:kind==='harness'?'automatic plugin reconnect':'explicit app-server reload',passed:true});
            await click('关闭面板');
          } finally { save(kind+'-reconnect-events',{events:host.events,stderr:host.stderr()});await host.close(); }
          await click('AI 与外部连接');
        }
        save('gates-host-results',hostResults);
      } else if (phase === 'resources') {
        const slow = await connect(); slow.pauseOutput();
        const unread = [];
        for(let batch=0;batch<4;batch++) { for(let i=0;i<12;i++) unread.push(slow.request('tools/list').catch(e=>({diagnostic:String(e)}))); await wait(550); }
        await wait(6500);
        check('slow non-reading stdout does not block healthy connection',!!(await c.request('ping')).result);
        check('non-reading stdout releases its bridge at the fixed output deadline',slow.hasExited());
        await slow.close(); await Promise.all(unread);
        save('slow-client',{requests:48,transcript:slow.transcript,stderr:slow.stderr()});
        const active=[c];
        for(let i=1;i<8;i++){const extra=await connect();check('connection '+i+' starts without authority',(await call(extra,'scope_get',{})).error?.code==='permission_denied');await grant();active.push(extra);}
        const ninth=minimalClient(config,5000);connections.push(ninth);
        let rejected=false;try{await ninth.request('ping');}catch(e){rejected=String(e).includes('bridge exited');}
        check('connection nine is rejected without evicting existing eight',rejected);await ninth.close();
        const durations=[],samples=[],started=Date.now(),minutes=Number(minutesText);
        if(!Number.isFinite(minutes)||minutes<1)throw Error('Explicit positive soak duration required');
        let rounds=0;
        while(Date.now()-started<minutes*60000){
          const tick=performance.now();
          const values=await Promise.all(active.map(conn=>call(conn,'notes_read',{projectId:null,noteId:args.operationId,source:'saved',offset:0,limit:16384})));
          durations.push(performance.now()-tick);
          fs.appendFileSync(path.join(out,'resources-latency.jsonl'),JSON.stringify({round:rounds+1,elapsedMs:Date.now()-started,batchMs:durations.at(-1)})+'\n');
          if(!values.every(v=>v?.data.source===args.source.slice(0,16384)))throw Error('Soak query content mismatch');
          rounds++;
          if(rounds===1||rounds%30===0){
            const processes=JSON.parse(execFileSync('powershell',['-NoProfile','-Command',`$all=Get-CimInstance Win32_Process;$ids=@(${pid},${active.map(x=>x.pid()).join(',')});do{$add=@($all|Where-Object{$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids}|ForEach-Object{$_.ProcessId});$ids+= $add}while($add.Count);Get-Process -Id $ids -ErrorAction SilentlyContinue|Select-Object Id,ProcessName,PrivateMemorySize64,WorkingSet64|ConvertTo-Json`],{encoding:'utf8'}));
            samples.push({elapsedMs:Date.now()-started,processes,heap:await cdp('Runtime.getHeapUsage')});save('resources-samples',samples);
          }
          if(rounds%30===0)save('resources-progress',{rounds,elapsedMs:Date.now()-started});
          await wait(1000);
        }
        save('resources-latency',{metric:'wall clock for concurrent batch of eight real 16 Ki UTF-16 reads',requestedMinutes:minutes,elapsedMs:Date.now()-started,rounds,durationsMs:durations});
        check('declared soak duration completed without content or transport failure',Date.now()-started>=minutes*60000);
        for(const extra of active.slice(1))await extra.close();
        await wait(500);
        check('surviving connection works after releasing seven clients',!!(await c.request('ping')).result);
      }
    }
    if(!normallyClosed){
      save(phase+'-fixed',read('gates-fixed'));
      await click('停止连接并撤销授权'); await click('关闭面板');
      save(phase+'-mcp-summary',{passed:checks.length,failed:0,limitations:['Synthetic keyboard/CDP is not physical keyboard, IME or screen reader acceptance','No model credentials or model session','Resource samples are observations, not proof of no native leaks']});
    }
  } finally {
    if(phase==='resources')save('resources-client-diagnostics',connections.map(c=>({pid:c.pid(),stderr:c.stderr(),recentFrames:c.transcript})));
    for(const c of connections)await c.close().catch(e=>save('client-close-error',{error:String(e)}));
  }
} catch(error) { save(phase+'-driver-error',{error:String(error),stack:error?.stack});throw error; }
finally { socket.close(); }
