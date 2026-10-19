import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import http from 'node:http';
import { fixtures } from './markdown-t13-fixtures.mjs';
const execute = promisify(execFile);
const [out, appId, phase, port, pidText] = process.argv.slice(2);
const pid = Number(pidText), root = path.join(process.env.APPDATA, appId);
if (!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t9\.run\d+$/.test(appId) || !pid) throw Error('Isolated native acceptance identity required');
const save = (name, value) => fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(value, null, 2));
const wait = ms => new Promise(r => setTimeout(r, ms));
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const result = { phase, appId, startedAt: new Date().toISOString(), checks: [], failures: [], boundary: 'Actual Windows dialogs, system clipboard and native keyboard; CDP drives web UI and observes exact state. No OS picker fixture variables.' };
let target;
for (let n = 0; n < 150; n++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(t.url)); } catch {} if (target) break; await wait(100); }
if (!target) throw Error('Isolated WebView missing');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let next = 0;
const pending = new Map(), exceptions = [], network = [];
let csp;
socket.onmessage = event => {
 const message = JSON.parse(event.data), task = pending.get(message.id);
 if (task) { pending.delete(message.id); clearTimeout(task.timer); message.error ? task.reject(Error(JSON.stringify(message.error))) : task.resolve(message.result); }
 else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params);
 else if (message.method === 'Network.requestWillBeSent') network.push(message.params.request.url);
 else if (message.method === 'Network.responseReceived') { const headers = message.params.response.headers; csp ??= headers['content-security-policy'] ?? headers['Content-Security-Policy']; }
};
const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timed out ' + method)); }, 60000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails)); return r.result?.value; };
const until = async expression => { const begin = Date.now(); while (Date.now() - begin < 60000) { if (await evaluate(expression)) return; await wait(50); } throw Error('Timed out: ' + expression); };
const invoke = (name, args = {}) => evaluate(`__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const sql = (query, values = []) => invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query, values });
const editor = 'document.querySelector(".cm-content").cmTile.root.view';
const source = () => evaluate(`${editor}.state.doc.toString()`);
const click = label => evaluate(`document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`);
const button = label => evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled);if(!b)throw Error('Unavailable button '+${JSON.stringify(label)});b.click()})()`);
const noDialog = () => until(`!document.querySelector('dialog[open]')`);
const saved = () => until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
const check = (name, ok, evidence) => { result.checks.push({ name, passed: !!ok, evidence }); if (!ok) throw Error(name); };
const native = async (action, value = '', name = action) => {
 const args = ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/markdown-t14-native.ps1', '-EvidenceDirectory', out, '-Action', action, '-Value', value, '-Name', name];
 try { const r = await execute('powershell.exe', args, { timeout: 40000, maxBuffer: 8 * 1024 * 1024 }); fs.writeFileSync(path.join(out, name + '.log'), r.stdout + r.stderr); return true; }
 catch (error) { fs.writeFileSync(path.join(out, name + '.log'), (error.stdout ?? '') + (error.stderr ?? '') + error.stack); if (String(error.stderr).includes('Refusing OS keyboard action: foreground is not isolated app')) { (result.acceptanceFindings ??= []).push({ id: 'T14-OS-FOCUS-' + name, status: 'pending', required: true, action, actual: 'Windows foreground PID check refused native keys; no key sent. Any subsequent CDP fixture setup is separate from OS acceptance.', evidence: name + '-focus-refused.json' }); return false; } throw error; }
};
const focus = async (all = false) => { await evaluate(`${editor}.dispatch({selection:{anchor:${all ? 0 : editor + '.state.doc.length'},head:${editor}.state.doc.length}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`); };
const screenshot = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const openTitle = async title => { const label = title.trim() || '未命名笔记'; await evaluate(`[...document.querySelectorAll('.note-list-item')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)}).click()`); await until(`document.querySelector('.title-input')?.value===${JSON.stringify(title)}`); };
const exportRaw = async (filename, name, collision = false) => {
 await click('导出当前 Markdown'); await button('导出 Markdown');
 await native('pick', filename, name + '-save-dialog');
 if (collision) { await until(`document.querySelector('.export-dialog')?.textContent.includes('名称冲突')`); check('real Save selection refuses existing target without overwriting', true); await button('取消导出'); }
 else { await until(`document.querySelector('[data-export-phase]')?.dataset.exportPhase==='ready'&&document.querySelector('[data-export-phase]')?.dataset.exportBusy==='false'`); await button('确认发布导出'); await until(`document.querySelector('[data-export-phase]')?.dataset.exportPhase==='published'`); }
 await button('关闭导出结果'); await noDialog();
};
try {
 await call('Runtime.enable'); await call('Network.enable'); await call('Page.enable'); await until(`!!document.querySelector('.app-shell')`);
 const environment = await invoke('draft_recovery_environment');
 check('native identity and all private paths verified before test writes', environment.appId === appId && environment.pid === pid && path.resolve(environment.database).toLowerCase() === path.join(root, 'mosaicmind.db').toLowerCase() && path.resolve(environment.journalDirectory).toLowerCase() === path.join(root, 'drafts-v1').toLowerCase() && path.resolve(environment.resourceDirectory).toLowerCase() === path.join(root, 'assets').toLowerCase() && await invoke('plugin:app|identifier') === appId, environment);
 check('SQL connection is the verified isolated database', (await sql('PRAGMA database_list')).some(row => path.resolve(row.file).toLowerCase() === path.resolve(environment.database).toLowerCase()));
 save('native-identity', { ...environment, verified: true, backups: path.join(root, 'backups-v2') });
 await native('inspect', '', phase + '-window');
 await evaluate(`fetch(location.href).then(r=>r.text())`);
 check('actual Release response CSP keeps self and blocks eval', typeof csp === 'string' && /script-src\s+[^;]*'self'/.test(csp) && !csp.includes('unsafe-eval'), csp);
 // DevTools defaults to bypassing CSP for Runtime.evaluate. Disable that
 // bypass explicitly; the initial failed attempt is retained as harness evidence.
 const evalResponse = await call('Runtime.evaluate', { expression: `(()=>{try{new Function('return 1')();return 'allowed'}catch(e){return e.name}})()`, returnByValue: true, allowUnsafeEvalBlockedByCSP: false });
 const evalProbe = evalResponse.result?.value;
 check('CSP runtime probe actually rejects Function construction', evalProbe === 'EvalError', evalProbe);
 if (phase === 'edit') {
  check('fresh native desktop database before UI creation', (await sql('SELECT id FROM notes')).length === 0);
  await click('新建笔记'); await until(`!!document.querySelector('.cm-content')`);
  const initial = await source();
  const text = '# T14 原生剪贴板\n\n中文 🧩 e\u0301 正文\uFEFF   \n\n:::unknown\n[[保留]]\n:::\n';
  const clip = path.join(out, 'clipboard-source.txt'); fs.writeFileSync(clip, text);
  await focus(true); const smallClipboard = await native('paste-text', clip, 'os-clipboard-small');
  if (!smallClipboard) { await call('Input.insertText', { text }); save('small-clipboard-fallback', { boundary: 'CDP fixture only; OS clipboard remains pending for this attempt. Earlier native-desktop-3 contains the successful real OS clipboard/undo/find observations.' }); }
  await until(`${editor}.state.doc.toString()===${JSON.stringify(text)}`); await saved();
  check((smallClipboard ? 'real OS clipboard' : 'CDP fixture') + ' preserves entire source', await source() === text);
  if (await native('key', 'CTRL+Z', 'os-undo')) { await until(`${editor}.state.doc.toString()===${JSON.stringify(initial)}`); if (await native('key', 'CTRL+Y', 'os-redo')) { await until(`${editor}.state.doc.toString()===${JSON.stringify(text)}`); await saved(); check('native Ctrl+Z/Y undo and redo exactly one paste transaction', await source() === text); } else { await focus(true); await call('Input.insertText', { text }); await saved(); } }
  await focus(); if (await native('key', 'CTRL+H', 'os-find')) { await until(`!!document.querySelector('[aria-label="查找文本"]')`); if (await native('key', 'ESC', 'os-find-escape')) { await until(`!document.querySelector('[aria-label="查找文本"]')`); check('native keyboard enters/exits find and restores body focus', await evaluate(`document.activeElement===(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM)`)); } else { await button('关闭查找'); } }
  await click('导入 Markdown 文档'); await native('cancel', '', 'os-open-cancel');
  await noDialog(); check('real Open cancellation retains the complete current body', await source() === text);
  const imported = '\uFEFF# 原生选择 中文 🧩 e\u0301  \r\n\r\n正文\uFEFF与空白\t  \r\n:::未知\r\n'+ '长行'.repeat(3000) + '\r\n';
  const inputFile = path.join(out, '原生 中文 空格.md'); const original = Buffer.from('\uFEFF' + imported); fs.writeFileSync(inputFile, original);
  await click('导入 Markdown 文档'); await native('pick', inputFile, 'os-open-import');
  await until(`!!document.querySelector('.markdown-import-dialog[open]')`); await button('确认导入'); await until(`!!document.querySelector('[data-import-status="成功"]')`);
  await evaluate(`document.querySelector('[data-import-status="成功"] button').click()`); await noDialog(); await saved();
  const note = (await sql('SELECT * FROM notes WHERE title=?', ['原生 中文 空格']))[0], content = JSON.parse(note.content_json);
  check('real Open imports BOM plus body FEFF/CRLF/long line exactly', content.source === imported && content.textFormat.bom === true && content.textFormat.eol === 'crlf' && note.plain_text === imported && fs.readFileSync(inputFile).equals(original));
  const outputFile = path.join(out, '正常关闭前 原文.md'); await exportRaw(outputFile, 'native-before-close');
  check('real Save exports identical original bytes before close', fs.readFileSync(outputFile).equals(original), { bytes: original.length, sha256: digest(original) });
  await exportRaw(outputFile, 'native-name-conflict', true);
  check('existing export bytes preserved on native name collision', fs.readFileSync(outputFile).equals(original));
  // A second real OS paste exercises the image format delivered by Windows, not File/DataTransfer simulation.
  await openTitle(''); await focus(); const bitmapClipboard = await native('paste-image', '', 'os-clipboard-bitmap');
  if (!bitmapClipboard) { const png = path.resolve('docs/audit/markdown-t14-20261019/editing-release-1/resource-source-files/中文 🧩 [图] &()#.png'); const pickedPng = path.join(out, '实际选择 图片.png'); fs.copyFileSync(png, pickedPng); await click('插入当前文档资源'); await native('pick', pickedPng, 'os-resource-open'); }
  await until(`!!document.querySelector('.resource-dialog[open]')`); await button('确认准备资源');
  await until(`!!document.querySelector('[data-resource-status="就绪"]')`); await button('插入就绪项到当前光标'); await noDialog(); await saved();
  await until(`!!document.querySelector('img[src^="blob:"]')`);
  check((bitmapClipboard ? 'real Windows bitmap clipboard' : 'real resource Open') + ' becomes authorized managed PNG and preview', (await sql('SELECT id FROM document_resource_operations')).length === 1 && await evaluate(`document.querySelector('img[src^="blob:"]').naturalWidth>0`));
  const resourceBody = await source();
  const clipboardTiming = [];
  for (const item of fixtures().filter(item => ['T13-100k', 'T13-1MiB'].includes(item.title))) {
   const file = path.join(out, 'clipboard-' + item.title + '.txt'); fs.writeFileSync(file, item.source);
   await evaluate(`window.__t14Paste=[];document.addEventListener('beforeinput',function observe(e){if(e.inputType!=='insertFromPaste')return;document.removeEventListener('beforeinput',observe,true);const s={start:performance.now(),type:e.inputType,trusted:e.isTrusted};__t14Paste.push(s);requestAnimationFrame(()=>{s.raf=performance.now();s.characters=${editor}.state.doc.length;requestAnimationFrame(()=>s.frame=performance.now())})},true)`);
   await focus(true); if (!await native('paste-text', file, 'os-paste-' + item.title)) { continue; }
   await until(`${editor}.state.doc.toString()===${JSON.stringify(item.source)}`); await saved();
   check('real OS clipboard large paste preserves exact full source ' + item.title, await source() === item.source);
   clipboardTiming.push({ title: item.title, bytes: Buffer.byteLength(item.source), events: await evaluate('__t14Paste'), boundary: 'Single real OS clipboard paste; beforeinput to two rAF opportunities, no physical scanout claim. Native helper startup is excluded.' });
   const restoreFixture = async () => { await focus(true); await call('Input.insertText', { text: resourceBody }); await saved(); };
   if (!await native('key', 'CTRL+Z', 'os-paste-undo-' + item.title)) { await restoreFixture(); continue; } await until(`${editor}.state.doc.toString()===${JSON.stringify(resourceBody)}`);
   if (!await native('key', 'CTRL+Y', 'os-paste-redo-' + item.title)) { continue; } await until(`${editor}.state.doc.toString()===${JSON.stringify(item.source)}`);
   if (!await native('key', 'CTRL+Z', 'os-paste-restore-' + item.title)) { await restoreFixture(); continue; } await until(`${editor}.state.doc.toString()===${JSON.stringify(resourceBody)}`); await saved();
   check('large OS paste undo/redo restores all original resource references ' + item.title, await source() === resourceBody);
  }
  save('native-large-clipboard', clipboardTiming);
  const token = crypto.randomBytes(10).toString('hex'), externalUrl = `http://127.0.0.1:19821/${token}`, marker = 'T14 Browser ' + token, received = [];
  const server = http.createServer((req, res) => { if (req.url !== '/' + token) { res.writeHead(404).end(); return; } received.push({ at: new Date().toISOString(), method: req.method, url: req.url, userAgent: req.headers['user-agent'] }); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }); res.end(`<!doctype html><meta charset="utf-8"><title>${marker}</title><h1>${marker}</h1><p>Actual external browser destination. Synthetic local fixture.</p>`); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(19821, '127.0.0.1', resolve); });
  try {
   const linkFile = path.join(out, 'browser-link-clipboard.txt'); fs.writeFileSync(linkFile, `\n[${marker}](${externalUrl})\n`);
   await focus(); if (!await native('paste-text', linkFile, 'os-link-paste')) { await call('Input.insertText', { text: fs.readFileSync(linkFile, 'utf8') }); } await saved();
   await until(`!![...document.querySelectorAll('.markdown-preview [role="link"]')].find(b=>b.textContent===${JSON.stringify(marker)})`);
   await evaluate(`[...document.querySelectorAll('.markdown-preview [role="link"]')].find(b=>b.textContent===${JSON.stringify(marker)}).click()`);
   const start = Date.now(); while (!received.length && Date.now() - start < 15000) await wait(100);
   const r = await execute('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/markdown-t14-external-browser.ps1', '-EvidenceDirectory', out, '-ExpectedUrl', externalUrl, '-Marker', marker], { timeout: 25000 });
   fs.writeFileSync(path.join(out, 'external-browser-ui.log'), r.stdout + r.stderr);
   const ui = JSON.parse(fs.readFileSync(path.join(out, 'external-browser-ui.json'), 'utf8').replace(/^\uFEFF/, ''));
   save('external-browser', { received, ui, appLocation: await evaluate('location.href'), boundary: 'Local HTTP server is the explicit external destination fixture; application UI/Worker remains embedded Release, with no Vite/dev dependency.' });
   check('actual external browser receives legal destination and main WebView stays embedded', received.length > 0 && await evaluate(`location.hostname==='tauri.localhost'`));
   result.externalBrowserUI = ui.passed ? 'passed' : 'pending';
  } finally { await new Promise(resolve => server.close(resolve)); }
  // Explicit legacy setup fixture; SQL prepares the old bare JSON, UI performs the edit.
  const legacyId = crypto.randomUUID(), legacyTitle = 'T14 旧富文本';
  const legacy = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧富文本', marks: [{ type: 'bold' }] }] }] };
  const now = new Date().toISOString();
  await invoke('plugin:sql|execute', { db: 'sqlite:mosaicmind.db', query: 'INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES(?,?,?,?,?,?)', values: [legacyId, legacyTitle, JSON.stringify(legacy), '旧富文本', now, now] });
  await button('我的笔记'); await until(`[...document.querySelectorAll('.note-list-item')].some(b=>b.getAttribute('aria-label')===${JSON.stringify(legacyTitle)})`); await openTitle(legacyTitle);
  await until(`!!document.querySelector('.prose-editor strong')`);
  await evaluate(`(()=>{const e=document.querySelector('.prose-editor');e.focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`);
  const legacyClip = path.join(out, 'legacy-clipboard.txt'); fs.writeFileSync(legacyClip, '继续编辑 🧩');
  const legacyOS = await native('paste-text', legacyClip, 'os-legacy-edit'); if (!legacyOS) await call('Input.insertText', { text: '继续编辑 🧩' }); await saved();
  const legacyAfter = (await sql('SELECT * FROM notes WHERE id=?', [legacyId]))[0];
  check('old TipTap bare JSON remains editable in its original format with bold (' + (legacyOS ? 'OS clipboard' : 'CDP input') + ')', JSON.parse(legacyAfter.content_json).format === 'tiptap' && legacyAfter.plain_text.includes('继续编辑 🧩') && await evaluate(`!!document.querySelector('.prose-editor strong')`));
  const conversionControls = await evaluate(`[...document.querySelectorAll('button')].filter(b=>/转换.*Markdown|Markdown.*副本/.test(b.textContent+' '+b.getAttribute('aria-label'))).map(b=>b.textContent)`);
  const conversionGap = { id: 'T14-G01', required: true, status: conversionControls.length ? 'pending' : 'failed', scenario: '明确创建 Markdown 副本并保留旧 TipTap', actual: conversionControls.length ? 'An entry exists; confirmation/conversion still needs a dedicated check' : 'Release UI has no conversion/Markdown-copy action; only original TipTap editing is implemented', availableToolbar: await evaluate(`[...document.querySelectorAll('.editor-toolbar button')].map(b=>b.getAttribute('aria-label'))`), originalFixture: legacy, editedRaw: legacyAfter.content_json, boundary: 'Missing pre-existing capability is recorded as a release blocker. T14 does not silently introduce a new serializer or reuse the known lossy legacy converter.' };
  save('legacy-conversion-gap', conversionGap); (result.acceptanceFindings ??= []).push(conversionGap);
  await screenshot('legacy-copy-entry-missing');
  save('native-expected', { inputFile, outputFile, importNoteId: note.id, importTitle: note.title, importRaw: note.content_json, originalSha256: digest(original), originalBase64: original.toString('base64'), clipboardSource: text, notes: await sql('SELECT id,title,content_json,plain_text,revision FROM notes'), sourceFiles: [inputFile, clip] });
  await screenshot('native-final-edit'); await native('capture', '', 'native-real-window');
 } else {
  const expected = JSON.parse(fs.readFileSync(path.join(out, 'native-expected.json')));
  for (const note of expected.notes) {
   check('new process SQLite full raw JSON/revision preserved: ' + note.id, (await sql('SELECT content_json,plain_text,revision FROM notes WHERE id=?', [note.id])).every(row => row.content_json === note.content_json && row.plain_text === note.plain_text && row.revision === note.revision));
   await openTitle(note.title);
   const content = JSON.parse(note.content_json);
   if (content.format === 'markdown') check('new process visible full source: ' + note.id, await source() === content.source.replaceAll('\r\n', '\n'));
   else check('new process original TipTap format/edited text retained', await evaluate(`document.querySelector('.prose-editor')?.textContent.includes('继续编辑 🧩')&&!!document.querySelector('.prose-editor strong')`));
  }
  await openTitle(expected.importTitle);
  const outputFile = path.join(out, '新进程重开 原文.md'); await exportRaw(outputFile, 'native-after-restart');
  check('normal close -> new process -> real Save exports byte-identical source', fs.readFileSync(outputFile).equals(Buffer.from(expected.originalBase64, 'base64')));
  await screenshot('native-restarted-source');
 }
 check('native desktop run has zero uncaught runtime exceptions', exceptions.length === 0, exceptions);
 result.network = network; result.csp = csp; result.passed = true;
} catch (error) {
 result.failures.push(error.stack); result.passed = false;
 try { result.ui = await evaluate(`({text:document.querySelector('.app-shell')?.textContent,focused:document.activeElement?.outerHTML})`); await screenshot('failed-' + phase); } catch {}
 throw error;
} finally { save('native-' + phase + '-results', result); socket.close(); }
