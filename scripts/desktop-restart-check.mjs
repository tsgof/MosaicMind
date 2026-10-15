// Run after desktop-regression.mjs has closed the isolated reliability build.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/desktop-restart-check.mjs <evidence-directory>');
const expectedAppId = process.env.MOSAICMIND_RELIABILITY_APP_ID ?? 'com.mosaicmind.reliability20261011';
const devUrl = process.env.MOSAICMIND_DEV_URL ?? 'http://127.0.0.1:1420';
const cdpPort = Number(process.env.MOSAICMIND_CDP_PORT ?? 19421);
const results = JSON.parse(fs.readFileSync(path.join(output, 'desktop-results.json'), 'utf8'));
const backupPath = results.find(entry => entry.backupPath)?.backupPath;
if (!backupPath) throw new Error('No backup path in desktop results');
const payload = JSON.parse(JSON.parse(fs.readFileSync(backupPath, 'utf8')).payload);

const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
const target = targets.find(item => item.type === 'page' && item.url.startsWith(devUrl));
if (!target) throw new Error('No isolated desktop WebView target');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let sequence = 0;
const pending = new Map();
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  clearTimeout(request.timeout);
  if (message.error) request.reject(new Error(JSON.stringify(message.error)));
  else request.resolve(message.result);
};
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timeout = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 12000);
  pending.set(id, { resolve, reject, timeout });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const rows = (query, values = []) => evaluate('window.__TAURI_INTERNALS__.invoke("plugin:sql|select",' + JSON.stringify({ db: 'sqlite:mosaicmind.db', query, values }) + ')');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async expression => {
  for (let i = 0; i < 60; i++) { if (await evaluate(expression)) return; await wait(100); }
  throw new Error('Condition failed: ' + expression);
};
const log = [];
const check = (name, value) => { if (!value) throw new Error(name); log.push({ name, passed: true }); };
const shot = async name => {
  const result = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(result.data, 'base64'));
};

try {
  await until('!!window.__TAURI_INTERNALS__?.invoke');
  check('restarted app is isolated reliability build', await evaluate('window.__TAURI_INTERNALS__.invoke("plugin:app|identifier")') === expectedAppId);
  await until('!!document.querySelector(".app-shell")');
  const database = await rows('SELECT * FROM notes');
  const lastRestore = (await rows("SELECT operation_id,request_json FROM note_operations WHERE json_extract(request_json,'$.kind')='restore' ORDER BY rowid DESC LIMIT 1"))[0];
  const restored = JSON.parse(lastRestore?.request_json ?? '{}').notes;
  check('restored operation persisted after restart', Array.isArray(restored) && restored.length === payload.notes.length);
  const byId = new Map(database.map(note => [note.id, note]));
  check('all restored copies persisted with exact content and dates', payload.notes.every(original => {
    const digest = createHash('sha256').update(lastRestore.operation_id + original.id).digest();
    digest[6] = (digest[6] & 15) | 80;
    digest[8] = (digest[8] & 63) | 128;
    const hex = digest.subarray(0, 16).toString('hex');
    const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
    const copyIntent = restored.find(note => note.id === id);
    const copy = copyIntent && byId.get(copyIntent.id);
    return !!copy && copy.id !== original.id && copyIntent.title === original.title && copyIntent.plainText === original.plainText && copyIntent.content === JSON.stringify(original.document) && copy.revision === 1 && copy.title === original.title && copy.plain_text === original.plainText && copy.content_json === JSON.stringify(original.document) && copy.created_at === original.createdAt && copy.updated_at === original.updatedAt && copy.deleted_at === original.deletedAt;
  }));
  const liveOriginal = payload.notes.filter(note => note.title.startsWith('混合恢复桌面验收 ') && note.deletedAt === null).sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  const modified = liveOriginal && byId.get(liveOriginal.id);
  check('backup-time original stays modified after restart', !!modified && modified.title.includes('（备份后修改）') && modified.revision > liveOriginal.revision);
  const final = database.find(note => note.title === '最终关闭验收 20261011' && note.plain_text.includes('关闭瞬间补写。'));
  check('dirty close saved final text across restart', !!final && final.deleted_at === null);
  check('SQLite integrity check passes after restart', (await rows('PRAGMA integrity_check'))[0]?.integrity_check === 'ok');

  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });
  check('restarted UI opens the local workspace shell', await evaluate('!!document.querySelector(".app-shell") && document.querySelector(".statusbar span:first-child")?.textContent === "本地工作区"'));
  const geometry = await evaluate('(() => { const main=document.querySelector(".main-panel").getBoundingClientRect(), inspector=document.querySelector(".inspector").getBoundingClientRect(); return { viewport:[innerWidth,innerHeight], width:document.documentElement.scrollWidth, main:main.toJSON(), inspector:inspector.toJSON() }; })()');
  check('1280 desktop remains a three-column layout without horizontal overflow', geometry.width === 1280 && Math.abs(geometry.main.right - geometry.inspector.left) <= 1 && geometry.inspector.width >= 240);
  log.push({ geometry, noteCount: database.length, restoredCopies: restored.length });
  if (await evaluate('document.documentElement.dataset.theme !== "light"')) await evaluate('document.querySelector("button[aria-label^=\\"切换浅色主题\\"],button[aria-label^=\\"切换深色主题\\"]")?.click()');
  await shot('15-restarted-light-1280x820');
  await evaluate('document.querySelector("button[aria-label^=\\"切换浅色主题\\"],button[aria-label^=\\"切换深色主题\\"]")?.click()');
  await shot('16-restarted-dark-1280x820');
} finally {
  fs.writeFileSync(path.join(output, 'restart-results.json'), JSON.stringify(log, null, 2));
  socket.close();
}
console.log(JSON.stringify(log, null, 2));
