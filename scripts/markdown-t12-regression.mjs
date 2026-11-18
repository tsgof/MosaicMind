import { editPhase } from './markdown-t12-edit.mjs';
import { verifyPreview } from './markdown-t12-preview-checks.mjs';
// T12 regression: copied existing T9 acceptance flow; selects standard input only in this fresh isolated app.
// Run only against an isolated Release EXE. Input.insertText is automation, not real IME acceptance.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { restartOrganizationChecks } from './markdown-t6-smoke.mjs';
import { restartImportChecks } from './markdown-t7-smoke.mjs';
import { restartResourceChecks } from './markdown-t8-smoke.mjs';
import { restartExportChecks } from './markdown-t9-smoke.mjs';
const [output, expectedAppId, phase, port = '19446'] = process.argv.slice(2);
const withPreview = process.argv.includes('--preview');
const withInteractions = process.argv.includes('--interactions');
const withOrganization = process.argv.includes('--organization');
const withImport = process.argv.includes('--markdown-import');
const withResources = process.argv.includes('--resources');
const withExport = process.argv.includes('--export');
if (!output || !expectedAppId?.startsWith('com.mosaicmind.releasesmoke.markdown') || !['edit', 'restart'].includes(phase)) throw new Error('Expected isolated output, app ID, edit|restart and optional CDP port');
fs.mkdirSync(output, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let target;
for (let index = 0; index < 120; index++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(item.url)); } catch { /* native startup */ }
  if (target) break;
  await wait(100);
}
if (!target) throw new Error('No isolated Release WebView2 target');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let sequence = 0;
const pending = new Map();
const checks = [];
const errors = [];
const networkRequests = [];
let csp;
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const request = pending.get(message.id);
    pending.delete(message.id); clearTimeout(request.timer);
    message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result);
  }
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  if (message.method === 'Network.requestWillBeSent') networkRequests.push(message.params.request.url);
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry.text);
  if (message.method === 'Network.responseReceived') csp = Object.entries(message.params.response.headers).find(([name]) => name.toLowerCase() === 'content-security-policy')?.[1] ?? csp;
};
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout ${method}`)); }, 15000);
  pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result?.value;
};
const until = async expression => {
  for (let i = 0; i < 400; i++) { if (await evaluate(expression)) return; await wait(100); }
  throw new Error(`Condition timed out: ${expression}`);
};
const check = (name, passed, detail) => { checks.push({ name, passed: !!passed, ...(detail === undefined ? {} : { detail }) }); if (!passed) throw new Error(name); };
const invoke = (command, args) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)},${JSON.stringify(args)})`);
const rows = (query, values = []) => invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query, values });
const execute = (query, values = []) => invoke('plugin:sql|execute', { db: 'sqlite:mosaicmind.db', query, values });
const click = label => evaluate(`document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`);
const tab = async label => { await evaluate(`[...document.querySelectorAll('[role=tab]')].find(node=>node.textContent.includes(${JSON.stringify(label)})).click()`); await wait(150); };
const input = async (selector, text) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); document.querySelector(${JSON.stringify(selector)}).select?.()`); if(text===''){await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8,nativeVirtualKeyCode:8});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8,nativeVirtualKeyCode:8});await until(`document.querySelector(${JSON.stringify(selector)}).value===''`);}else await call('Input.insertText', { text }); };
const key = async (name, code, modifiers = 0) => {
  const nativeKey = name === 'Enter' ? { windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' } : {};
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, modifiers, ...nativeKey });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, modifiers, ...(name === 'Enter' ? { windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 } : {}) });
};
const editorSource = 'document.querySelector(".cm-content")?.cmTile?.root?.view?.state.doc.toString()';
const editorView = 'document.querySelector(".cm-content").cmTile.root.view';
const nativeSize = (width, height) => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/resize-smoke-window.ps1', '-Width', String(width), '-Height', String(height)], { encoding: 'utf8' }).replace(/^\uFEFF/, ''));
const screenshot = async name => { const shot = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(shot.data, 'base64')); };
const saved = () => until('document.querySelector(".statusbar")?.textContent.includes("已保存在本机")');
const displayMode = name => evaluate(`(()=>{const root=document.querySelector('.markdown-display-modes'), select=root.querySelector('select'); if(select.getClientRects().length){select.value=[...select.options].find(node=>node.textContent===${JSON.stringify(name)}).value;select.dispatchEvent(new Event('change',{bubbles:true}));}else [...root.querySelectorAll('button')].find(node=>node.textContent===${JSON.stringify(name)}).click();})()`);
const previewReady = () => until('document.querySelector(".markdown-preview")?.getAttribute("aria-busy")==="false" && !!document.querySelector(".markdown-preview-body")');
const previewChecks = async () => {await verifyPreview({ get previewReady(){return previewReady;}, get check(){return check;}, get evaluate(){return evaluate;}, get until(){return until;}, get networkRequests(){return networkRequests;} });};
const openTitle = async title => {
  await input('.search-field input', title);
  await until(`[...document.querySelectorAll('.note-list-item')].some(node=>node.getAttribute('aria-label')===${JSON.stringify(title)})`);
  await evaluate(`[...document.querySelectorAll('.note-list-item')].find(node=>node.getAttribute('aria-label')===${JSON.stringify(title)}).click()`);
  await until(`document.querySelector('.title-input')?.value===${JSON.stringify(title)}`);
};
let expected;
let appearance;
let organization;
try {
  await call('Runtime.enable'); await call('Log.enable'); await call('Network.enable'); await call('Page.enable');
  await until('!!document.querySelector(".app-shell")');
  const appId = await invoke('plugin:app|identifier', {});
  check('isolated Release identifier before any write', appId === expectedAppId, appId);
  const environment = await invoke('draft_recovery_environment', {});
  const processIdentity = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-Process -Id ${Number(process.env.MOSAICMIND_SMOKE_PID)} | Select-Object Id,Path,@{Name='startedAt';Expression={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  check('T12 exact PID EXE and StartTime verified before writes', processIdentity.Id === environment.pid && processIdentity.Path === process.env.MOSAICMIND_SMOKE_EXECUTABLE && Date.parse(processIdentity.startedAt) === Date.parse(process.env.MOSAICMIND_SMOKE_STARTED_AT));
  check('T12 regression native identity/database/journal/resource paths verified before writes', environment.appId === appId && environment.pid === Number(process.env.MOSAICMIND_SMOKE_PID) && path.resolve(environment.database).toLowerCase() === path.join(process.env.APPDATA,appId,'mosaicmind.db').toLowerCase() && path.resolve(environment.journalDirectory).toLowerCase() === path.join(process.env.APPDATA,appId,'drafts-v1').toLowerCase() && path.resolve(environment.resourceDirectory).toLowerCase() === path.join(process.env.APPDATA,appId,'assets').toLowerCase());
  fs.writeFileSync(path.join(output,phase+'-identity.json'),JSON.stringify(environment,null,2));
  // Fetch the production document's actual response headers without navigating/reloading the page.
  await evaluate('fetch(location.href).then(response=>response.text())');
  csp ??= await evaluate('document.querySelector(\'meta[http-equiv="Content-Security-Policy"]\')?.content');
  check('actual Release CSP retains script-src self and excludes unsafe-eval', typeof csp === 'string' && /script-src\s+[^;]*'self'/.test(csp) && !csp.includes('unsafe-eval'), csp);
  const notices = await evaluate('fetch("/EDITOR-THIRD-PARTY-NOTICES.txt").then(response=>response.text())');
  check('distributed editor license notices include Cherry and CodeMirror', notices.includes('@mosaicmind/cherry-editor') && notices.includes('Apache') && notices.includes('@codemirror/view') && notices.includes('Permission is hereby granted'));
  if (phase === 'edit') {await editPhase({ get check(){return check;}, get rows(){return rows;}, get evaluate(){return evaluate;}, get click(){return click;}, get until(){return until;}, get input(){return input;}, get withPreview(){return withPreview;}, get editorSource(){return editorSource;}, get saved(){return saved;}, get withInteractions(){return withInteractions;}, get nativeSize(){return nativeSize;}, get call(){return call;}, get previewChecks(){return previewChecks;}, get screenshot(){return screenshot;}, get displayMode(){return displayMode;}, get invoke(){return invoke;}, get networkRequests(){return networkRequests;}, get wait(){return wait;}, get key(){return key;}, get tab(){return tab;}, get appearance(){return appearance;}, set appearance(value){appearance=value;}, get previewReady(){return previewReady;}, get execute(){return execute;}, get editorView(){return editorView;}, get openTitle(){return openTitle;}, get withOrganization(){return withOrganization;}, get output(){return output;}, get organization(){return organization;}, set organization(value){organization=value;}, get withImport(){return withImport;}, get withResources(){return withResources;}, get withExport(){return withExport;}, get expected(){return expected;}, set expected(value){expected=value;}, get appId(){return appId;} });} else {
    expected = JSON.parse(fs.readFileSync(path.join(output, 'expected.json'), 'utf8'));
    const current = (await rows('SELECT * FROM notes WHERE id=$1', [expected.id]))[0];
    check('source matches full text after normal close and genuine process restart', JSON.parse(current.content_json).source === expected.source && current.plain_text === expected.source);
    check('text format metadata survives restart', JSON.stringify(JSON.parse(current.content_json).textFormat) === JSON.stringify(expected.textFormat));
    if (withInteractions) {
      const appearance = JSON.parse((await rows('SELECT value_json FROM app_settings WHERE key=$1', ['markdown.editor.appearance.v1']))[0].value_json);
      check('T5 all appearance settings survive actual process restart in SQLite', JSON.stringify(appearance) === JSON.stringify(expected.appearance), appearance);
    }
    await openTitle(expected.title); await until('!!document.querySelector(".cm-content")');
    check('restarted UI opens the complete original source', await evaluate(editorSource) === expected.source);
    if (withInteractions) {
      await click('编辑外观');
      await until(`document.querySelector('select[aria-label="编辑字号"]').value==='20'`);
      check('T5 restarted UI actually applies persisted appearance', await evaluate(`getComputedStyle(${editorView}.scrollDOM).fontSize==='20px' && document.querySelector('select[aria-label="编辑字体"]').value==='serif' && document.querySelector('input[aria-label="分栏比例"]').value==='60'`));
      await screenshot('13-t5-restarted-settings'); await click('编辑外观');
    }
    if (withOrganization) await restartOrganizationChecks({ evaluate, check, rows, input, until, screenshot, expected: JSON.parse(fs.readFileSync(path.join(output, 'organization-expected.json'), 'utf8')) });
    if (withImport) await restartImportChecks({ evaluate, check, rows, input, until, screenshot, openTitle, editorSource, output, mainTitle: expected.title });
    if (withResources) await restartResourceChecks({ evaluate, check, rows, until, screenshot, openTitle, editorSource, output, mainTitle: expected.title, displayMode });
    if (withExport) await restartExportChecks({ evaluate, check, rows, until, screenshot, openTitle, editorSource, output, mainTitle: expected.title });
    if (withPreview) { await previewChecks(); await screenshot('08-restarted-preview'); }
    check('legacy rich content also survives process restart', JSON.stringify(JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [expected.legacyId]))[0].content_json)) === JSON.stringify(expected.legacyEdited));
    check('SQLite integrity after process restart', (await rows('PRAGMA integrity_check'))[0].integrity_check === 'ok');
    await screenshot('05-restarted-source');
    fs.writeFileSync(path.join(output, 'restarted-note.json'), JSON.stringify(current, null, 2));
  }
  if (withImport) check('T7 imported remote images never trigger a network request', !networkRequests.some(url => url.includes('markdown-t7.invalid')));
  if (withResources) check('T8 remote/adjacent image sources never produce network requests', !networkRequests.some(url => url.includes('markdown-t8.invalid') || url.includes('相邻.png')));
  if (withExport) check('T9 external resources are never fetched during export', !networkRequests.some(url => url.includes('markdown-t9.invalid')));
  check('zero runtime/CSP errors', errors.length === 0, errors);
  console.log(JSON.stringify({ phase, checks: checks.length, passed: true }));
} catch (error) {
  try {
    await screenshot('failure-state');
    const context = await evaluate(`({title:document.querySelector('.title-input')?.value,query:document.querySelector('.search-field input')?.value,rows:document.querySelectorAll('.note-list-item').length,listBusy:document.querySelector('.note-list')?.getAttribute('aria-busy'),folder:document.querySelector('select[aria-label="文件夹筛选"]')?.value,currentFolder:document.querySelector('select[aria-label="当前文档文件夹"]')?.value,dialog:document.querySelector('dialog[open] h2')?.textContent,status:document.querySelector('.statusbar')?.textContent})`);
    fs.writeFileSync(path.join(output, 'failure-context.json'), JSON.stringify(context, null, 2));
  } catch { /* retain the original failure */ }
  try {
    const geometry = await evaluate(`[...document.querySelectorAll('html,body,#root,.app-shell,.workspace-grid,.main-panel,.editor-host-frame,.markdown-panel,.markdown-panes,.markdown-source,.cm-scroller,.markdown-preview-pane')].map(n=>({tag:n.tagName,class:n.className,hidden:n.hidden,rect:n.getBoundingClientRect().toJSON(),clientHeight:n.clientHeight,scrollHeight:n.scrollHeight,scrollTop:n.scrollTop,overflow:getComputedStyle(n).overflow}))`);
    fs.writeFileSync(path.join(output, 'failure-geometry.json'), JSON.stringify(geometry, null, 2));
  } catch { /* preserve the assertion even when the page is unavailable */ }
  throw error;
} finally {
  fs.writeFileSync(path.join(output, `${phase}-results.json`), JSON.stringify({ phase, checks, errors, csp, networkRequests, url: target.url, realIME: 'pending: Input.insertText is not an IME test', systemBrowser: withPreview ? 'actual UI activation invoked native command without error; OS browser destination not inspected' : 'not tested' }, null, 2));
  for (const request of pending.values()) clearTimeout(request.timer);
  socket.close();
}
