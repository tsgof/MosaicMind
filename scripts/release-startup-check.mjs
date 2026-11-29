// Run against an isolated Release EXE, not tauri dev, to exercise the actual CSP.
import fs from 'node:fs';
import path from 'node:path';

const [output, expectedAppId, port = '19431'] = process.argv.slice(2);
if (!output || !expectedAppId?.startsWith('com.mosaicmind.releasesmoke')) {
  throw new Error('Usage: node scripts/release-startup-check.mjs <output> <com.mosaicmind.releasesmoke...> [CDP port]');
}
fs.mkdirSync(output, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let target;
for (let i = 0; i < 100; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = targets.find(item => item.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(item.url));
    if (target) break;
  } catch { /* The native process can take a moment to expose CDP. */ }
  await wait(100);
}
if (!target) throw new Error('No Release WebView found; launch the isolated EXE with WebView2 remote debugging enabled.');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
const pending = new Map();
const errors = [];
const checks = [];
let sequence = 0;
let csp;
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const request = pending.get(message.id);
    if (request) {
      pending.delete(message.id);
      clearTimeout(request.timer);
      message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result);
    }
  }
  if (message.method === 'Runtime.exceptionThrown') {
    const detail = message.params.exceptionDetails;
    errors.push(detail.exception?.description ?? detail.text);
  }
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
    errors.push(message.params.entry.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    errors.push(message.params.args.map(argument => argument.description ?? argument.value ?? argument.type).join(' '));
  }
  if (message.method === 'Network.responseReceived' && message.params.type === 'Document') {
    const header = Object.entries(message.params.response.headers).find(([name]) => name.toLowerCase() === 'content-security-policy');
    if (header) csp = header[1];
  }
};
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 10000);
  pending.set(id, { resolve, reject, timer });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result?.value;
};
const check = (name, passed) => {
  checks.push({ name, passed: Boolean(passed) });
  if (!passed) throw new Error(name);
};
const until = async expression => {
  for (let i = 0; i < 120; i++) {
    if (await evaluate(expression)) return;
    await wait(100);
  }
  throw new Error(`Timed out waiting for ${expression}`);
};
try {
  await until('typeof window.__TAURI_INTERNALS__?.invoke === "function"');
  await call('Runtime.enable');
  await call('Log.enable');
  await call('Page.enable');
  await call('Network.enable');
  const appId = await evaluate('window.__TAURI_INTERNALS__.invoke("plugin:app|identifier")');
  check('isolated Release app identifier', appId === expectedAppId);
  errors.length = 0;
  await call('Page.reload', { ignoreCache: true });
  await until('!!document.querySelector(".app-shell")');
  check('Release workspace rendered', true);
  csp ??= await evaluate('document.querySelector(\'meta[http-equiv="Content-Security-Policy"]\')?.content');
  check('Release CSP present without unsafe-eval', typeof csp === 'string' && csp.includes('script-src') && !csp.includes("'unsafe-eval'"));
  for (const view of ['画布', '思维导图', '知识图谱', '时间线', '文档']) {
    await evaluate(`[...document.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.includes(${JSON.stringify(view)})).click()`);
    await until(`document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.includes(${JSON.stringify(view)})`);
    await wait(250);
    check(`view renders: ${view}`, await evaluate('!!document.querySelector(".app-shell") && document.querySelector(".main-panel").childElementCount > 1'));
  }
  const identity = await evaluate('window.__TAURI_INTERNALS__.invoke("draft_recovery_environment", {})');
  const expectedDatabase = path.join(process.env.APPDATA, expectedAppId, 'mosaicmind.db');
  check('isolated SQLite path', identity.appId === expectedAppId && identity.database.toLowerCase() === expectedDatabase.toLowerCase());
  const title = `Release 启动验收 ${Date.now()}`;
  await until('!!document.querySelector(\'button[aria-label="新建笔记"]:enabled\')');
  await evaluate('document.querySelector(\'button[aria-label="新建笔记"]\').click()');
  await until('!!document.querySelector("[data-document-title]")');
  await evaluate('document.querySelector("[data-document-title]").dispatchEvent(new KeyboardEvent("keydown", { key: "F2", bubbles: true }))');
  await until('!!document.querySelector(\'input[aria-label="新文档名称"]\')');
  await evaluate('document.querySelector(\'input[aria-label="新文档名称"]\').select()');
  await call('Input.insertText', { text: title });
  await evaluate('[...document.querySelectorAll("dialog[open] button")].find(button => button.textContent.trim() === "保存名称").click()');
  await until('!document.querySelector("dialog[open]") && document.querySelector(".statusbar")?.textContent.includes("已保存在本机")');

  const query = { db: 'sqlite:mosaicmind.db', query: 'SELECT title FROM notes WHERE title = $1', values: [title] };
  check('note saved through native SQLite', (await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',${JSON.stringify(query)})`)).length === 1);
  const screenshot = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'release-workspace.png'), Buffer.from(screenshot.data, 'base64'));
  await call('Page.reload', { ignoreCache: true });
  await until('!!document.querySelector(".app-shell")');
  check('note persists after reload', (await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:sql|select',${JSON.stringify(query)})`)).length === 1);
  const integrity = await evaluate('window.__TAURI_INTERNALS__.invoke("plugin:sql|select",{db:"sqlite:mosaicmind.db",query:"PRAGMA integrity_check",values:[]})');
  check('SQLite integrity', integrity[0]?.integrity_check === 'ok');
  check('no runtime or CSP errors', errors.length === 0);
  console.log(JSON.stringify({ passed: true, checks: checks.length, appId, url: target.url }, null, 2));
} finally {
  fs.writeFileSync(path.join(output, 'release-results.json'), JSON.stringify({ checks, errors, csp, url: target.url }, null, 2));
  for (const request of pending.values()) clearTimeout(request.timer);
  socket.close();
}
