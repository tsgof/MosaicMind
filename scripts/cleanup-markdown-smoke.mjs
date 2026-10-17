// Failed-attempt cleanup only: verify the exact isolated identifier, remove this harness's
// injected SQL failures. The PowerShell runner alone requests the normal OS close.
const [port, expected] = process.argv.slice(2);
if (!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t[789]\./.test(expected ?? '')) throw new Error('Expected exact isolated identifier');
const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page' && t.url.includes('tauri.localhost'));
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => { socket.onopen = r; });
let id = 0; const pending = new Map();
socket.onmessage = e => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
const evaluate = async expression => { const request = ++id; const p = new Promise(r => pending.set(request, r)); socket.send(JSON.stringify({ id: request, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); const result = await p; if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
try {
  const appId = await evaluate('window.__TAURI_INTERNALS__.invoke("plugin:app|identifier")');
  if (appId !== expected) throw new Error('Isolation check failed');
  for (const trigger of ['t7_active_failure', 't7_import_failure', 't8_resource_failure', 't8_body_failure', 't9_body_failure']) await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:sql|execute',{db:'sqlite:mosaicmind.db',query:'DROP TRIGGER IF EXISTS ${trigger}',values:[]})`);
  console.log(JSON.stringify({ appId, removedHarnessFailureTriggers: true, normalCloseDelegatedToRunner: true }));
} finally { socket.close(); }
