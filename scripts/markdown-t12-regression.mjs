// T12 regression: copied existing T9 acceptance flow; selects standard input only in this fresh isolated app.
// Run only against an isolated Release EXE. Input.insertText is automation, not real IME acceptance.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { interactionChecks, performanceChecks } from './markdown-t5-smoke.mjs';
import { organizationChecks, restartOrganizationChecks } from './markdown-t6-smoke.mjs';
import { importChecks, restartImportChecks } from './markdown-t7-smoke.mjs';
import { resourceChecks, restartResourceChecks } from './markdown-t8-smoke.mjs';
import { exportChecks, restartExportChecks } from './markdown-t9-smoke.mjs';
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
const displayMode = name => evaluate(`[...document.querySelectorAll('.markdown-display-modes button,.markdown-reading')].find(node=>node.textContent===${JSON.stringify(name)}).click()`);
const previewReady = () => until('document.querySelector(".markdown-preview")?.getAttribute("aria-busy")==="false" && !!document.querySelector(".markdown-preview-body")');
const previewChecks = async () => {
  await previewReady();
  check('preview renders real CommonMark and GFM DOM', await evaluate(`(() => { const p=document.querySelector('.markdown-preview-body'); return p.querySelector('h1')?.textContent==='中文 🧩 e\u0301' && p.querySelector('strong')?.textContent==='加粗' && p.querySelector('em')?.textContent==='强调' && p.querySelector('del')?.textContent==='删除' && !!p.querySelector('blockquote') && !!p.querySelector('hr') && !!p.querySelector('ol li ul li') && p.querySelectorAll('table th').length===2 && p.querySelector('table td')?.textContent==='a | b' && p.querySelector('input[type=checkbox]')?.disabled && p.querySelector('input[type=checkbox]')?.checked; })()`));
  check('unknown fence and Mermaid remain literal; JavaScript highlights locally', await evaluate(`(() => { const p=document.querySelector('.markdown-preview-body'); return p.querySelectorAll('pre code').length>=4 && p.textContent.includes('unknown-lang') && [...p.querySelectorAll('pre code')].some(n=>n.textContent===${JSON.stringify('# literal\n- [x] fence literal')}) && !!p.querySelector('.hljs-keyword') && p.textContent.includes('graph TD; A-->B'); })()`));
  check('raw HTML, scripts, iframe, SVG and events stay inert text', await evaluate(`(() => { const p=document.querySelector('.markdown-preview-body'); return !window.__markdownPwned && !p.querySelector('script,iframe,svg,img,[onerror],[onload],[onclick]') && p.textContent.includes('<script>window.__markdownPwned=1</script>'); })()`));
  check('remote and local images are address-bearing placeholders', await evaluate(`document.querySelectorAll('.markdown-preview-body .md-image-placeholder').length===3 && document.querySelector('.markdown-preview-body').textContent.includes('https://markdown-t4.invalid/tracker.png') && document.querySelector('.markdown-preview-body').textContent.includes('../../secret.png')`));
  check('no remote image or embedded HTML network requests', !networkRequests.some(url => url.includes('markdown-t4.invalid')), networkRequests.filter(url => url.includes('markdown-t4.invalid')));
  check('preview cannot navigate WebView through hrefs', await evaluate(`!document.querySelector('.markdown-preview-body a[href]') && document.querySelectorAll('.markdown-preview-body [role=link]').length===1`));
  check('Front Matter and footnotes visibly degrade to raw content', await evaluate(`(() => { const text=document.querySelector('.markdown-preview-body').textContent; return text.includes('title: 不写入标题') && text.includes('[^n]: 脚注原文') && text.includes('$x^2$'); })()`));
};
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
  check('T12 regression native identity/database/journal/resource paths verified before writes', environment.appId === appId && environment.pid === Number(process.env.MOSAICMIND_SMOKE_PID) && path.resolve(environment.database).toLowerCase() === path.join(process.env.APPDATA,appId,'mosaicmind.db').toLowerCase() && path.resolve(environment.journalDirectory).toLowerCase() === path.join(process.env.APPDATA,appId,'drafts-v1').toLowerCase() && path.resolve(environment.resourceDirectory).toLowerCase() === path.join(process.env.APPDATA,appId,'assets').toLowerCase());
  fs.writeFileSync(path.join(output,phase+'-identity.json'),JSON.stringify(environment,null,2));
  // Fetch the production document's actual response headers without navigating/reloading the page.
  await evaluate('fetch(location.href).then(response=>response.text())');
  csp ??= await evaluate('document.querySelector(\'meta[http-equiv="Content-Security-Policy"]\')?.content');
  check('actual Release CSP retains script-src self and excludes unsafe-eval', typeof csp === 'string' && /script-src\s+[^;]*'self'/.test(csp) && !csp.includes('unsafe-eval'), csp);
  const notices = await evaluate('fetch("/EDITOR-THIRD-PARTY-NOTICES.txt").then(response=>response.text())');
  check('distributed editor license notices', notices.includes('@codemirror/view') && notices.includes('Permission is hereby granted'));
  if (phase === 'edit') {
    check('new isolated database is empty', (await rows('SELECT id FROM notes')).length === 0);
    await click('新建笔记'); await until('!!document.querySelector(".cm-content")');
    await click('编辑外观'); await until(`!!document.querySelector('[aria-label="正文输入方式"]')`);
    await evaluate(`(()=>{const node=document.querySelector('[aria-label="正文输入方式"]');node.value='standard';node.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until('!document.querySelector(".markdown-native-input")'); await click('编辑外观');
    const title = `Markdown Release 中文 ${Date.now()}`;
    await input('.title-input', title);
    const source = withPreview ? '---\ntitle: 不写入标题\n---\n\n# 中文 🧩 e\u0301\n\n**加粗** *强调* ~~删除~~ `inline`  \n硬换行\n\n> 引用\n\n---\n\n1. 外层\n   - 内层\n\n- [x] GFM\n- [ ] 待办\n\n| 名称 | 值 |\n| :--- | ---: |\n| a \\| b | 内容 |\n\n```unknown-lang\n# literal\n- [x] fence literal\n```\n\n~~~js\nconst value = "安全高亮";\n~~~\n\n```mermaid\ngraph TD; A-->B\n```\n\n[外链](https://example.com/) [危险](javascript:alert%281%29) [文件](file:///C:/secret) [IPC](ipc://invoke)\n\n![远程](https://markdown-t4.invalid/tracker.png)\n![绝对](file:///C:/secret.png)\n![穿越](../../secret.png)\n\n<script>window.__markdownPwned=1</script>\n<svg onload="window.__markdownPwned=1"><foreignObject>evil</foreignObject></svg>\n<iframe src="https://markdown-t4.invalid/frame"></iframe>\n\n$x^2$ [^n]\n\n[^n]: 脚注原文\n\n:::未知语法\n[[保留|别名]]\n:::\n' : '# 中文 🧩 e\u0301  \n\n```custom-lang\n# literal\n```\n\n1. 外层\n   - 内层\n\n- [x] GFM\n\n:::未知语法\n[[保留|别名]]\n:::\n';
    await input('.cm-content', source);
    check('real CodeMirror displays complete source', await evaluate(editorSource) === source);
    await saved();
    let current = (await rows('SELECT * FROM notes WHERE title=$1', [title]))[0];
    check('native SQLite stores the exact Markdown source', JSON.parse(current.content_json).source === source && current.plain_text === source);
    if (withPreview) {
      await call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
      await previewChecks();
      check('wide mode displays source and preview columns', await evaluate(`document.querySelector('.markdown-source').getBoundingClientRect().width>200 && document.querySelector('.markdown-preview-pane').getBoundingClientRect().width>200`));
      await screenshot('00-live-split-dark');
      await evaluate(`window.__t4Editor=document.querySelector('.cm-content').cmTile.root.view; window.__t4Editor.dispatch({selection:{anchor:4,head:9}}); window.__t4Selection=window.__t4Editor.state.selection.toJSON()`);
      for (const mode of ['阅读预览', '源码', '即时编辑', '分栏']) await displayMode(mode);
      check('display toggles and preview preserve instance and selection', await evaluate(`window.__t4Editor===document.querySelector('.cm-content').cmTile.root.view && JSON.stringify(window.__t4Editor.state.selection.toJSON())===JSON.stringify(window.__t4Selection)`) && await evaluate(editorSource) === source);
      let refused = false;
      try { await invoke('open_markdown_link', { url: 'file:///C:/secret' }); } catch { refused = true; }
      check('native link command rejects disk URLs', refused);
      const requestsBeforeClick = networkRequests.length;
      await evaluate(`document.querySelector('.markdown-preview-body [role=link]').click()`);
      for (let i = 0; i < 20 && !networkRequests.slice(requestsBeforeClick).some(url => url.includes('open_markdown_link')); i++) await wait(100);
      await wait(300);
      check('explicit external activation invokes native command without WebView navigation', networkRequests.slice(requestsBeforeClick).some(url => url.includes('open_markdown_link')) && await evaluate(`!document.querySelector('.markdown-preview [role=alert]') && location.hostname==='tauri.localhost'`));
      await evaluate('document.querySelector(".cm-content").focus()');
    }
    await key('z', 'KeyZ', 2); // Ctrl+Z
    check('CodeMirror undo removes the inserted source', await evaluate(editorSource) === '');
    await key('y', 'KeyY', 2); // Windows Ctrl+Y redo
    check('CodeMirror redo restores full source', await evaluate(editorSource) === source);
    await tab('知识图谱'); await tab('笔记');
    check('source and undo survive graph round trip', await evaluate(editorSource) === source && await evaluate('!document.querySelector(\'button[aria-label="撤销编辑"]\').disabled'));
    await saved();
    if (withInteractions) appearance = await interactionChecks({ evaluate, call, check, click, key, input, wait, until, previewReady, screenshot, rows, execute, saved, source, editorSource, editorView });
    await execute(`CREATE TRIGGER markdown_smoke_failure BEFORE UPDATE ON notes WHEN OLD.id='${current.id}' BEGIN SELECT RAISE(ABORT,'markdown_smoke_disk_failure'); END`);
    await evaluate('document.querySelector(".cm-content").focus()'); await key('End', 'End', 2);
    await call('Input.insertText', { text: '保存失败仍保留  \n' });
    const failedSource = source + '保存失败仍保留  \n';
    await until('document.querySelector(".statusbar")?.textContent.includes("保存失败")');
    check('failed save retains visible complete draft and feedback', await evaluate(editorSource) === failedSource && await evaluate('!!document.querySelector(".error-banner[role=alert]")'));
    check('failed save leaves native SQLite content unchanged', JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [current.id]))[0].content_json).source === source);
    await screenshot('01-save-failure');
    await invoke('plugin:window|close', { label: 'main' }); await wait(500);
    check('normal close is prevented while body saving fails', await evaluate('!!document.querySelector(".app-shell")'));
    await execute('DROP TRIGGER markdown_smoke_failure');
    await evaluate('[...document.querySelectorAll(".error-banner button")].find(node=>node.textContent==="重试").click()'); await saved();
    check('retry persists exact failed draft', JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [current.id]))[0].content_json).source === failedSource);
    if (withPreview) { await previewReady(); check('save receipts and preview updates preserve editor instance', await evaluate(`window.__t4Editor===document.querySelector('.cm-content').cmTile.root.view`)); }
    await evaluate('[...document.querySelectorAll("button")].find(node=>node.textContent.includes("本地备份与恢复")).click()');
    await until('[...document.querySelectorAll(".backup-dialog button")].some(node=>node.textContent==="创建本地备份"&&!node.disabled)');
    await evaluate('[...document.querySelectorAll("dialog button")].find(node=>node.textContent==="创建本地备份").click()');
    await until('document.querySelector("[data-backup-phase]")?.dataset.backupPhase==="complete"');
    check('T12 backup includes committed Markdown without omitting it', await evaluate('document.querySelector(".backup-output")?.textContent.includes("回读验证")')); await screenshot('02-document-backup');
    await evaluate('[...document.querySelectorAll(".backup-dialog button")].find(node=>node.textContent==="返回编辑").click()');
    const legacyId = crypto.randomUUID();
    const legacyDocument = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧富文本中文 🧩', marks: [{ type: 'bold' }] }] }] };
    await execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)', [legacyId, '旧富文本 Release', JSON.stringify(legacyDocument), '旧富文本中文 🧩', new Date().toISOString()]);
    await openTitle('旧富文本 Release'); await until('!!document.querySelector(".prose-editor")');
    check('legacy rich text opens with original bold mark', await evaluate('document.querySelector(".prose-editor").textContent') === '旧富文本中文 🧩' && await evaluate('document.querySelector(".prose-editor strong")?.textContent') === '旧富文本中文 🧩');
    await evaluate('document.querySelector(".prose-editor").focus()'); await key('End', 'End', 2); await call('Input.insertText', { text: '继续编辑' }); await saved();
    const legacyEdited = JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [legacyId]))[0].content_json);
    check('legacy editing retains TipTap format', legacyEdited.format === 'tiptap' && legacyEdited.document.content[0].content.some(node => node.text.includes('继续编辑')));
    await openTitle(title); await until('!!document.querySelector(".cm-content")');
    check('reopening Markdown retains full source', await evaluate(editorSource) === failedSource);
    if (withPreview) await previewChecks();
    await call('Emulation.setDeviceMetricsOverride', { width: 760, height: 560, deviceScaleFactor: 1, mobile: false });
    if (withInteractions) {
      const actual = nativeSize(760, 560);
      check('T5 native minimum window size applied', actual.clientWidth === 760 * actual.dpi / 96 && actual.clientHeight === 560 * actual.dpi / 96, actual);
      await click('编辑外观');
      const settingsUsable = await evaluate(`document.querySelector('.markdown-settings').getBoundingClientRect().height>40 && document.documentElement.scrollWidth<=innerWidth`);
      await screenshot('12a-t5-settings-760x560'); await click('文档目录');
      const outlineUsable = await evaluate(`document.querySelector('.markdown-outline').getBoundingClientRect().height>20`);
      await screenshot('12b-t5-outline-760x560'); await evaluate(`${editorView}.focus()`); await key('f', 'KeyF', 2);
      await screenshot('12-t5-controls-760x560');
      const minimumGeometry = await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,find:!!document.querySelector('.markdown-find'),editorHeight:${editorView}.scrollDOM.clientHeight})`);
      check('T5 minimum viewport controls remain available without page overflow', settingsUsable && outlineUsable && minimumGeometry.scrollWidth<=minimumGeometry.width && minimumGeometry.find && minimumGeometry.editorHeight>=100, minimumGeometry);
      await evaluate(`Array.from(document.querySelectorAll('.markdown-find button')).find(n=>n.textContent==='关闭查找').click()`);
    }
    check('minimum viewport has editable area without page overflow', await evaluate('document.documentElement.scrollWidth<=innerWidth && document.querySelector(".cm-content").getBoundingClientRect().width>100'));
    await screenshot('03-dark-760x560');
    await click('切换浅色主题'); await screenshot('04-light-760x560');
    if (withPreview) {
      check('narrow split degrades to a single source column', await evaluate(`getComputedStyle(document.querySelector('.markdown-preview-pane')).display==='none' && document.querySelector('.cm-content').getBoundingClientRect().width>100`));
      await displayMode('阅读预览'); await previewReady();
      check('narrow preview uses a single visible column without overflow', await evaluate(`document.querySelector('.markdown-source').getBoundingClientRect().width===0 && document.querySelector('.markdown-preview-pane').getBoundingClientRect().width>100 && document.documentElement.scrollWidth<=innerWidth`));
      await screenshot('06-preview-light-760x560'); await click('切换深色主题'); await screenshot('07-preview-dark-760x560');
      await displayMode('源码');
    }
    await call('Emulation.clearDeviceMetricsOverride');
    if (withInteractions && !withOrganization) {
      nativeSize(1600, 900);
      const performanceResult = await performanceChecks({ evaluate, call, check, input, key, until, previewReady, saved, editorView, editorSource, os, execute, openTitle, record: value => fs.writeFileSync(path.join(output, 'performance-progress.json'), JSON.stringify(value, null, 2)) });
      fs.writeFileSync(path.join(output, 'performance.json'), JSON.stringify(performanceResult, null, 2));
      await openTitle(title); await until('!!document.querySelector(".cm-content")'); await previewReady();
      check('T5 large-document measurements leave original complete source intact', await evaluate(editorSource) === failedSource);
    }
    if (withOrganization) {
      nativeSize(1600, 900);
      organization = await organizationChecks({ evaluate, call, check, click, key, input, wait, until, screenshot, rows, execute, saved, source: failedSource, editorSource, editorView, openTitle, title, legacyId, nativeSize });
      fs.writeFileSync(path.join(output, 'organization-expected.json'), JSON.stringify(organization, null, 2));
    }
    if (withImport) {
      const imported = await importChecks({ evaluate, call, check, click, key, input, wait, until, screenshot, rows, execute, saved, editorSource, editorView, openTitle, title, nativeSize, output, organization });
      fs.writeFileSync(path.join(output, 'import-expected.json'), JSON.stringify(imported, null, 2));
      organization.metadata = await rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id');
      organization.folders = await rows('SELECT id,project_id,parent_id,name,deleted_at FROM folders ORDER BY id');
      fs.writeFileSync(path.join(output, 'organization-expected.json'), JSON.stringify(organization, null, 2));
    }
    if (withResources) {
      const resources = await resourceChecks({ evaluate, call, check, click, key, input, wait, until, screenshot, rows, execute, saved, editorSource, editorView, openTitle, title, nativeSize, output, organization, displayMode });
      fs.writeFileSync(path.join(output, 'resource-expected.json'), JSON.stringify(resources, null, 2));
      organization.metadata = await rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id');
      fs.writeFileSync(path.join(output, 'organization-expected.json'), JSON.stringify(organization, null, 2));
    }
    if (withExport) {
      const exported = await exportChecks({ evaluate, call, check, click, key, input, wait, until, screenshot, rows, execute, saved, editorSource, editorView, openTitle, title, nativeSize, output });
      fs.writeFileSync(path.join(output, 'export-expected.json'), JSON.stringify(exported, null, 2));
    }
    // Leave a dirty final transaction; the runner requests a native normal close immediately.
    await evaluate('document.querySelector(".cm-content").focus()'); await key('End', 'End', 2);
    await call('Input.insertText', { text: '正常关闭瞬间补写。  \n' });
    expected = { id: current.id, title, source: failedSource + '正常关闭瞬间补写。  \n', appId, legacyId, legacyEdited, textFormat: JSON.parse(current.content_json).textFormat, ...(appearance ? { appearance } : {}) };
    check('final close draft is visible', await evaluate(editorSource) === expected.source);
    fs.writeFileSync(path.join(output, 'expected.json'), JSON.stringify(expected, null, 2));
  } else {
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
  throw error;
} finally {
  fs.writeFileSync(path.join(output, `${phase}-results.json`), JSON.stringify({ phase, checks, errors, csp, networkRequests, url: target.url, realIME: 'pending: Input.insertText is not an IME test', systemBrowser: withPreview ? 'actual UI activation invoked native command without error; OS browser destination not inspected' : 'not tested' }, null, 2));
  for (const request of pending.values()) clearTimeout(request.timer);
  socket.close();
}
