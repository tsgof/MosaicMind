// Read-only diagnostics after the guarded runner's normal close deadline.
import fs from 'node:fs';
import path from 'node:path';
const [out, appId, port, pid] = process.argv.slice(2);
if (!appId?.startsWith('com.mosaicmind.releasesmoke.')) throw Error('Independent identity required');
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p => p.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(p.url));
if (!page) throw Error('No renderer after close deadline');
const socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { socket.onopen = r; socket.onerror = j; });
let sequence = 0; const pending = new Map();
socket.onmessage = e => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { clearTimeout(p.timer); pending.delete(m.id); m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result); } };
const call = (method, params) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => reject(Error('Diagnostic timeout')), 8000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
try {
  const response = await call('Runtime.evaluate', { expression: `window.__TAURI_INTERNALS__.invoke('draft_recovery_environment')`, awaitPromise: true, returnByValue: true });
  const identity = response.result.value;
  if (identity.appId !== appId || identity.pid !== Number(pid) || path.resolve(identity.database).toLowerCase() !== path.resolve(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase()) throw Error('Close identity mismatch');
  const state = await call('Runtime.evaluate', { expression: `({closeProbe:window.__closeProbe,status:document.querySelector('.statusbar')?.textContent,alerts:[...document.querySelectorAll('[role="alert"]')].map(n=>n.textContent),checkpoint:document.querySelector('[data-checkpoint-status]')?.outerHTML,dialogs:[...document.querySelectorAll('dialog[open]')].map(n=>n.textContent),composition:document.querySelector('.cm-content')?.cmTile?.root.view.compositionStarted,resources:document.querySelector('.resource-dialog')?.textContent,previewBusy:document.querySelector('.markdown-preview')?.getAttribute('aria-busy')})`, returnByValue: true });
  fs.writeFileSync(path.join(out, 'close-failed.json'), JSON.stringify({ identity, state: state.result.value }, null, 2));
  fs.writeFileSync(path.join(out, 'close-failed.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
} finally { socket.close(); }
