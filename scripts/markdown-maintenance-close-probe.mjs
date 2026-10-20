// Start the existing isolated T11 native transaction hold, then return to the
// runner for an ordinary HWND close with its unchanged 20s deadline.
import fs from 'node:fs';
import path from 'node:path';
const [out, appId, port, pidText] = process.argv.slice(2);
if (!/^com\.mosaicmind\.releasesmoke\.markdown20261018\.t11\.run\d{14}$/.test(appId)) throw Error('T11 identity required');
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p => p.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(p.url));
const socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });
let seq = 0; const pending = new Map();
socket.onmessage = e => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result); } };
const call = (method, params) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const fault = path.join(out, 'native-history-fault.txt');
try {
  const identity = await evaluate(`window.__TAURI_INTERNALS__.invoke('draft_recovery_environment')`);
  if (identity.appId !== appId || identity.pid !== Number(pidText) || path.resolve(identity.database).toLowerCase() !== path.resolve(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase()) throw Error('Maintenance close identity mismatch');
  const markerFile = path.join(process.env.APPDATA, appId, 'history-maintenance-test-ready'), old = fs.existsSync(markerFile) ? fs.statSync(markerFile).mtimeMs : 0;
  fs.writeFileSync(fault, 'hold-before-commit');
  await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='历史版本');b.click()})()`);
  for (let n = 0; n < 100; n++) { if (await evaluate(`!![...document.querySelectorAll('.note-history-dialog button')].find(b=>b.textContent==='执行一批维护'&&!b.disabled)`)) break; await wait(50); }
  await evaluate(`[...document.querySelectorAll('.note-history-dialog button')].find(b=>b.textContent==='执行一批维护'&&!b.disabled).click()`);
  let marker;
  for (let n = 0; n < 100; n++) { if (fs.existsSync(markerFile) && fs.statSync(markerFile).mtimeMs > old) { marker = JSON.parse(fs.readFileSync(markerFile)); if (marker.pid === Number(pidText)) break; } await wait(50); }
  if (marker?.pid !== Number(pidText)) throw Error('Native transaction did not reach hold');
  const reachedAt = new Date().toISOString();
  // The hold is a pre-existing fixed 30s native fixture, not a product timeout.
  // Request closing with ~15s left; retain the normal runner deadline unchanged.
  await wait(15000);
  fs.writeFileSync(path.join(out, 'maintenance-close-ready.json'), JSON.stringify({ identity, marker, reachedAt, returnedAt: new Date().toISOString(), existingNativeHoldMs: 30000, normalCloseDeadlineMs: 20000, boundary: 'Real native transaction still held when driver returns. Runner verifies PID/EXE/StartTime then sends normal main HWND close; post-exit physical checks validate committed data and integrity.' }, null, 2));
} finally { fs.writeFileSync(fault, ''); socket.close(); }
