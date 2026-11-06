import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const [round, attempt, mode = 'readback', port = '19862'] = process.argv.slice(2);
if (!/^[a-z0-9-]+$/.test(attempt) || !['edit', 'readback', 'retry'].includes(mode) || !/^\d+$/.test(port) || +port < 1024 || +port > 65535) throw Error('Invalid D02 driver arguments');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const manifest = read(path.join(round, 'candidate.json'));
if (fs.realpathSync(round) !== manifest.root || !/^com\.mosaicmind\.releasesmoke\.d02\.run[0-9a-f]+$/.test(manifest.appId)) throw Error('Isolated round required');
const dir = path.join(round, attempt);
const identity = read(path.join(dir, 'identity.json'));
const save = (name, value) => fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(value, null, 2));
const processScript = path.resolve('scripts/d02-process.ps1');
const guard = (label, action = 'Verify') => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', processScript, '-Round', round, '-Attempt', attempt, '-Action', action, '-Label', label, '-Port', port], { encoding: 'utf8', timeout: 45000 });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let page;
for (let i = 0; i < 150; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p => p.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(p.url)); } catch { /* native readiness observed separately */ }
  if (page) break;
  await wait(100);
}
if (!page) throw Error('No WebView: inspect native preload trace');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let sequence = 0;
const pending = new Map();
const results = { mode, appId: manifest.appId, pid: identity.pid, checks: [], closeStages: [] };
socket.onmessage = event => {
  const message = JSON.parse(event.data), request = pending.get(message.id);
  if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(Error(JSON.stringify(message.error))) : request.resolve(message.result); }
  if (message.method === 'Runtime.bindingCalled' && message.params.name === '__d02Close') { results.closeStages.push(JSON.parse(message.params.payload)); save('results', results); }
};
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 15000);
  pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
  return result.result?.value;
};
const mutation = async (label, expression) => { guard(label); return evaluate(expression); };
const until = async expression => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await wait(100); } throw Error('Timeout: ' + expression); };
const check = (label, passed, detail) => { results.checks.push({ label, passed: !!passed, detail }); save('results', results); if (!passed) throw Error(label); };
const query = (sql, values = []) => evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',${JSON.stringify({ db: 'sqlite:mosaicmind.db', query: sql, values })})`);
const screenshot = async name => { const shot = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(shot.data, 'base64')); };
try {
  await until('!!document.querySelector(".app-shell") || !!document.querySelector(".boot-screen[role=alert]")');
  guard('renderer-observed');
  const native = await evaluate('window.__TAURI_INTERNALS__.invoke("draft_recovery_environment")');
  check('native identity and actual database', native.appId === manifest.appId && native.pid === identity.pid && path.resolve(native.database) === manifest.database, native);
  results.initialStages = await evaluate('globalThis.__d02');
  check('renderer ready', await evaluate('!!document.querySelector(".app-shell")'));
  const migrations = await query('SELECT version,success FROM _sqlx_migrations ORDER BY version');
  check('0001–0020 applied successfully', migrations.length === 20 && migrations.every((r, i) => r.version === i + 1 && r.success === 1), migrations);

  if (mode === 'edit') {
    await mutation('new-note', `document.querySelector('button[aria-label="新建笔记"]').click()`);
    await until('!!document.querySelector(".title-input")');
    const title = `D02 隔离验收合成笔记 ${Date.now()}`;
    await mutation('title-focus', `document.querySelector('.title-input').focus();document.querySelector('.title-input').select()`);
    guard('title-input'); await call('Input.insertText', { text: title });
    const editor = `document.querySelector('textarea.markdown-native-input') ?? document.querySelector('.cm-content[contenteditable="true"]')`;
    await until(`!!(${editor})`);
    await mutation('body-focus', `(${editor}).focus()`);
    check('actual editable surface focused', await evaluate(`document.activeElement === (${editor})`));
    const body = '# D02 synthetic\n\n首次编辑、保存与回读。\n';
    guard('body-input'); await call('Input.insertText', { text: body });
    for (let i = 0; i < 150; i++) {
      const saved = await query('SELECT content_json FROM notes WHERE title=?', [title]);
      if (saved.length === 1 && JSON.parse(saved[0].content_json).source === body) break;
      await wait(100);
    }
    await until('document.querySelector(".statusbar")?.textContent.includes("已保存在本机")');
    const notes = await query('SELECT id,title,content_json,revision FROM notes WHERE title=?', [title]);
    check('first edit saved via original coordinator', notes.length === 1 && JSON.parse(notes[0].content_json).source === body, notes);
    fs.writeFileSync(path.join(round, 'expected-note.json'), JSON.stringify(notes[0], null, 2), { flag: 'wx' });
  } else {
    const expected = read(path.join(round, 'expected-note.json'));
    const notes = await query('SELECT id,title,content_json,revision FROM notes WHERE id=?', [expected.id]);
    check('same database readback matches saved snapshot', JSON.stringify(notes[0]) === JSON.stringify(expected), notes);
  }

  if (mode === 'retry') {
    // Test-only IPC fault. Real SQL preload failure is a separate native process experiment.
    await mutation('set-controlled-listener-fault', `sessionStorage.setItem('d02-fault','close-protection')`);
    guard('controlled-renderer-reload');
    await call('Page.enable');
    await call('Page.reload', { ignoreCache: true });
    await until('document.querySelector(".boot-screen[role=alert]")?.textContent.includes("close-protection")');
    await until('globalThis.__d02?.owners===0');
    const failed = await evaluate('({stages:globalThis.__d02,listeners:window.__d02Listeners,message:document.querySelector(".boot-screen").textContent})');
    save('failed-attempt', failed);
    check('failed attempt releases registered resources and listeners', failed.listeners.faults === 1 && failed.listeners.adds === failed.listeners.removes && Object.keys(failed.listeners.active).length === 0 && failed.stages.owners === 0, failed);
    await mutation('explicit-startup-retry', `document.querySelector('.boot-screen button').click()`);
    await until('!!document.querySelector(".app-shell")');
    const retried = await evaluate('({stages:globalThis.__d02,listeners:window.__d02Listeners})');
    save('retried-attempt', retried);
    const names = Object.values(retried.listeners.active);
    check('retry does not duplicate close/progress/connection listeners', names.length === new Set(names).size && names.filter(x => x === 'tauri://close-requested').length === 1 && names.filter(x => x === 'document-backup-progress').length === 1, retried);
    const failedStage = retried.stages.events.find(e => e.state === 'error');
    check('D01 classifies close protection and preserves explicit code', failedStage?.stage === 'close-protection' && failedStage.code === 'D02_LISTENER_REJECTED', failedStage);
  }
  check('integrity check', (await query('PRAGMA integrity_check'))[0]?.integrity_check === 'ok');
  await screenshot('workspace');
  results.finalStages = await evaluate('globalThis.__d02');
  await call('Runtime.addBinding', { name: '__d02Close' });
  await evaluate('window.addEventListener("mosaicmind:close-stage",e=>__d02Close(JSON.stringify(e.detail)))');
  guard('normal-close', 'Close');
  await wait(500);
  guard('post-close-resource-check', 'Absent');
  results.passed = true;
} catch (error) { results.error = String(error); throw error; }
finally { save('results', results); for (const request of pending.values()) clearTimeout(request.timer); socket.close(); }
