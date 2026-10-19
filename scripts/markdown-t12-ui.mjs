// Actual isolated Release UI. SQL is used for inspection and explicitly labelled fixtures.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
const [output, appId, phase, port, pidText] = process.argv.slice(2), pid = Number(pidText);
if (!/^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.(source|target|upgrade)\d+$/.test(appId) || !pid) throw Error('Exact T12 identity/PID required');
const wait = ms => new Promise(r => setTimeout(r, ms));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const save = (name, value) => fs.writeFileSync(path.join(output, name + '.json'), JSON.stringify(value, null, 2));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
let page;
for (let n = 0; n < 150; n++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(x.url)); } catch {} if (page) break; await wait(100); }
if (!page) throw Error('T12 WebView unavailable');
const socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let seq = 0; const pending = new Map(), checks = [], errors = [];
socket.onmessage = event => { const m = JSON.parse(event.data), r = pending.get(m.id); if (r) { clearTimeout(r.timer); pending.delete(m.id); m.error ? r.reject(Error(JSON.stringify(m.error))) : r.resolve(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails); };
const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 20000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails)); return r.result?.value; };
const until = async expression => { for (let n = 0; n < 300; n++) { if (await evaluate(expression)) return; await wait(100); } throw Error('UI condition timeout: ' + expression); };
const check = (name, passed, detail) => { checks.push({ name, passed: !!passed, ...(detail === undefined ? {} : { detail }) }); if (!passed) throw Error(name); };
const invoke = (name, args = {}) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const rows = (query, values = []) => invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query, values });
const execute = (query, values = []) => invoke('plugin:sql|execute', { db: 'sqlite:mosaicmind.db', query, values });
const button = async (label, scope = '') => { const query = `[...document.querySelectorAll(${JSON.stringify(scope ? scope + ' button' : 'button')})].find(n=>n.textContent===${JSON.stringify(label)})`; await until(`(()=>{const b=${query};return b&&!b.disabled})()`); await evaluate(`(${query}).click()`); };
const click = label => evaluate(`document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`);
const input = async (selector, text) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();document.querySelector(${JSON.stringify(selector)}).select?.()`); await call('Input.insertText', { text }); };
const choose = (label, value) => evaluate(`(()=>{const s=document.querySelector('select[aria-label=${JSON.stringify(label)}]');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
const editor = 'document.querySelector(".cm-content").cmTile.root.view';
const key = async (key, code, vk, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };
const bodyInput = async (text, replace = false) => { await evaluate(`${editor}.dispatch({selection:{anchor:${replace ? '0,head:' + editor + '.state.doc.length' : editor + '.state.doc.length'}}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`); await call('Input.insertText', { text }); await key('s', 'KeyS', 83, 2); await until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`); };
const note = async id => (await rows('SELECT * FROM notes WHERE id=?', [id]))[0];
const shot = async name => fs.writeFileSync(path.join(output, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const noDialog = () => until(`!document.querySelector('dialog[open]')`);
const backup = async () => { await button('本地备份与恢复'); await until(`!!document.querySelector('.backup-dialog[open]')`); };
const backupPhase = value => until(`document.querySelector('[data-backup-phase]')?.dataset.backupPhase===${JSON.stringify(value)}`);
const faultPath = path.join(output, 'backup-fault.txt');
const fault = value => { fs.writeFileSync(faultPath, value); if (fs.existsSync(faultPath + '.ready')) fs.unlinkSync(faultPath + '.ready'); };
const ready = async value => { for (let n = 0; n < 300; n++) { if (fs.existsSync(faultPath + '.ready') && fs.readFileSync(faultPath + '.ready', 'utf8') === value) return; await wait(100); } throw Error('Native fault boundary not reached: ' + value); };
const closeBackup = async () => { await button('返回编辑', '.backup-dialog'); await noDialog(); };
const openTitle = async title => { await until(`[...document.querySelectorAll('.note-list-item')].some(n=>n.getAttribute('aria-label')===${JSON.stringify(title)})`); await evaluate(`[...document.querySelectorAll('.note-list-item')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(title)}).click()`); await until(`document.querySelector('.title-input')?.value===${JSON.stringify(title)}`); };
const insertResources = async files => { fs.writeFileSync(path.join(output, 'resource-pick.json'), JSON.stringify(files)); await click('插入当前文档资源'); await button('确认准备资源', '.resource-dialog'); await until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===${files.length}`); await button('插入就绪项到当前光标', '.resource-dialog'); await noDialog(); await click('查看资源任务'); await button('关闭资源结果', '.resource-dialog'); await noDialog(); await until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`); };
const dump = async () => {
  const result = {}, quote = n => '"' + n.replaceAll('"', '""') + '"';
  for (const { name } of await rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")) {
    const columns = await rows(`PRAGMA table_info(${quote(name)})`);
    const fields = columns.flatMap(({name:c}) => [`typeof(${quote(c)})`, `CASE WHEN typeof(${quote(c)})='blob' THEN hex(${quote(c)}) ELSE ${quote(c)} END`]);
    result[name] = (await rows(`SELECT json_array(${fields.join(',')}) AS row_json FROM ${quote(name)} ORDER BY row_json`)).map(r => JSON.parse(r.row_json));
  }
  return result;
};
let expected = fs.existsSync(path.join(output, 'expected.json')) ? read(path.join(output, 'expected.json')) : {};
try {
  await call('Runtime.enable'); await until(`!!document.querySelector('.app-shell')`);
  const environment = await invoke('draft_recovery_environment');
  const root = path.join(process.env.APPDATA, appId);
  check('native app/PID/DB/journal/assets identities checked before every test write', environment.appId === appId && environment.pid === pid && await invoke('plugin:app|identifier') === appId && path.resolve(environment.database).toLowerCase() === path.join(root, 'mosaicmind.db').toLowerCase() && path.resolve(environment.journalDirectory).toLowerCase() === path.join(root, 'drafts-v1').toLowerCase() && path.resolve(environment.resourceDirectory).toLowerCase() === path.join(root, 'assets').toLowerCase(), environment);
  check('actual SQL plugin connection uses independent DB', (await rows('PRAGMA database_list')).some(r => path.resolve(r.file).toLowerCase() === path.resolve(environment.database).toLowerCase()));
  save(`phase-${phase}-identity`, { ...environment, verified: true });
  if (phase === 'source') {
    check('source starts empty', (await rows('SELECT id FROM notes')).length === 0);
    await choose('当前项目', '__create'); await until(`!!document.querySelector('.project-dialog[open]')`); await input('.project-dialog input', 'T12 UI 项目'); await button('创建项目'); await noDialog();
    const project = (await rows('SELECT * FROM projects'))[0];
    await button('新建文件夹'); await input('.folder-dialog input', 'T12 UI 文件夹'); await button('保存文件夹'); await noDialog();
    const folder = (await rows('SELECT * FROM folders'))[0];
    const source = '\uFEFF# T12 原文 🧩 e\u0301  \r\n\r\n保留尾随空格  \r\n[外部](https://example.com/a)\r\n```md\r\nmosaicmind-resource:00000000-0000-4000-8000-000000000000\r\n```\r\n';
    const documentPath = path.resolve(output, 'source-fidelity.md'); fs.writeFileSync(documentPath, Buffer.from('\uFEFF' + source)); fs.writeFileSync(path.join(output, 'markdown-pick.json'), JSON.stringify([documentPath]));
    prepareResourceFixtures(output); const fixtures = read(path.join(output, 'resource-fixtures.json')); const png = fixtures.files.find(f => f.relative.endsWith('.png')).filename;
    const text = path.resolve(output, 'history-only.txt'); fs.writeFileSync(text, 'T12 historical resource 🧩 e\u0301\r\n'.repeat(5000));
    await click('导入 Markdown 文档'); await button('确认导入', '.markdown-import-dialog'); await until(`!!document.querySelector('.markdown-import-results li button')`); await evaluate(`document.querySelector('.markdown-import-results li button').click()`); await noDialog(); await until(`!!document.querySelector('.cm-content')`);
    const main = (await rows('SELECT * FROM notes'))[0];
    await input('.title-input', 'T12 UI 主文档'); await bodyInput('首次 UI 编辑'); await insertResources([png, text]);
    const bindings = await rows('SELECT * FROM document_resource_operations WHERE note_id=? ORDER BY id', [main.id]); const image = bindings.find(b => b.mime === 'image/png');
    await bodyInput(source + `\r\n![T12 图片](mosaicmind-resource:${image.id})\r\n`, true);
    for (let n = 0; n < 3; n++) { const before = await note(main.id); await bodyInput(`UI 修订 ${n} 🧩 e\u0301  `); await until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`); check('source UI edit advances one revision ' + n, (await note(main.id)).revision === before.revision + 1); }
    await choose('当前文档文件夹', folder.id); await button('收藏文档'); await until(`document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true'`);
    await click('新建笔记'); await until(`document.querySelector('.title-input')?.value===''`); await input('.title-input', 'T12 UI 回收站'); await bodyInput('回收站共享图片\n'); await insertResources([png]);
    const trash = (await rows("SELECT * FROM notes WHERE title='T12 UI 回收站'"))[0]; await button('移到回收站'); await until(`!!document.querySelector('dialog[open]')`); await button('移到回收站', 'dialog'); await noDialog();
    // Explicit fixtures for models without a creation UI: legacy TipTap, nested folder, tags, note_links.
    const legacy = crypto.randomUUID(), child = crypto.randomUUID(), tag = crypto.randomUUID(), link = crypto.randomUUID();
    const rich = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧富文本 🧩 e\u0301  ', marks: [{ type: 'bold' }] }] }] };
    await execute('INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', [legacy, project.id, 'T12 旧富文本夹具', JSON.stringify(rich), '旧富文本 🧩 e\u0301  ', new Date().toISOString(), new Date().toISOString()]);
    await execute('INSERT INTO folders(id,project_id,parent_id,name) VALUES(?,?,?,?)', [child, project.id, folder.id, 'T12 层级夹具']);
    await execute('INSERT INTO tags(id,name) VALUES(?,?)', [tag, 'T12 已用标签']); await execute('INSERT INTO note_tags(note_id,tag_id) VALUES(?,?)', [main.id, tag]); await execute('INSERT INTO note_tag_links(note_id,tag_id) VALUES(?,?)', [main.id, tag]); await execute('INSERT INTO note_links(id,source_note_id,target_note_id,label) VALUES(?,?,?,?)', [link, main.id, trash.id, 'T12 关系夹具']);
    await execute('INSERT INTO app_settings(key,value_json) VALUES(?,?)', ['t12.excluded.fixture', '{"excluded":"fixture-only-not-a-key"}']);
    await button('我的笔记'); await choose('文件夹筛选', '__all'); await openTitle('T12 旧富文本夹具'); await evaluate(`document.querySelector('.prose-editor').focus()`); await key('End', 'End', 35, 2); await call('Input.insertText', { text: 'UI 继续编辑' }); await key('s', 'KeyS', 83, 2); await until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
    await openTitle('T12 UI 主文档'); await evaluate(`window.__t12Editor=${editor};window.__t12Selection=${editor}.state.selection.toJSON()`);
    const before = await rows('SELECT * FROM notes ORDER BY id'), histories = await rows('SELECT * FROM note_versions ORDER BY note_id,revision'), allBefore = await dump();
    fault('after-snapshot-pause'); await backup(); await button('创建本地备份', '.backup-dialog'); await ready('after-snapshot-pause');
    // Actual external write + actual T11 maintenance after the read transaction has pinned its cutoff.
    await execute("UPDATE notes SET title='T12 外部较新标题',revision=revision+1 WHERE id=?", [trash.id]);
    const maintenance = await invoke('maintain_note_history', { noteId: main.id }); save('during-backup-maintenance', maintenance);
    fault(''); await backupPhase('complete');
    const backupPath = await evaluate(`document.querySelector('.backup-output').textContent.match(/验证：(.+)。可复制/)[1]`); check('UI created a native v2 package', fs.readFileSync(backupPath).subarray(0, 8).toString() === 'MMBK0002');
    const bytes = fs.readFileSync(backupPath), length = Number(bytes.readBigUInt64BE(8)), manifest = JSON.parse(bytes.subarray(80, 80 + length).toString());
    check('backup uses one pre-external-write committed snapshot', isDeepStrictEqual(manifest.tables.notes, before) && isDeepStrictEqual([...manifest.tables.note_versions].sort((a,b) => a.note_id.localeCompare(b.note_id) || a.revision-b.revision), histories));
    check('historical-only resource and shared file included without settings/receipts', manifest.tables.asset_records.length === 2 && manifest.tables.bindings.length === 3 && !JSON.stringify(manifest).includes('fixture-only-not-a-key') && !('note_operations' in manifest.tables));
    check('backup UI preserves exact editor instance and selection', await evaluate(`window.__t12Editor===${editor}&&JSON.stringify(window.__t12Selection)===JSON.stringify(${editor}.state.selection.toJSON())`));
    expected = { sourceAppId: appId, sourceRoot: root, backupPath, packageHash: hash(bytes), manifest, mainId: main.id, trashId: trash.id, legacyId: legacy, projectId: project.id, folderId: folder.id, childId: child, sourceFiles: manifest.tables.asset_records.map(a => ({ id: a.id, sha256: a.sha256, bytes: a.size_bytes })) };
    save('expected', expected); save('source-before-backup-tables', allBefore); save('source-after-backup-tables', await dump()); await shot('80-source-backup'); await closeBackup();
  } else if (phase === 'write-interrupt') {
    check('independent destination starts empty', (await rows('SELECT * FROM notes')).length === 0);
    fs.writeFileSync(path.join(output, 'backup-pick.json'), JSON.stringify(expected.backupPath));
    await backup(); const before = await dump(); await button('选择备份并预检', '.backup-dialog'); await backupPhase('ready'); check('preflight leaves every DB table unchanged', isDeepStrictEqual(before, await dump()));
    check('confirmation contains source format, counts and independent-copy explanation', await evaluate(`document.querySelector('.backup-dialog').textContent.includes('v2 文档资源包')&&document.querySelector('.backup-dialog').textContent.includes('独立副本')`));
    await call('Emulation.setDeviceMetricsOverride', { width: 760, height: 560, deviceScaleFactor: 1, mobile: false }); await shot('81-preflight-dark-760x560'); await evaluate(`document.documentElement.dataset.theme='light'`); await shot('82-preflight-light-760x560'); check('preflight has no horizontal overflow at 760x560', await evaluate(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.backup-dialog').scrollWidth<=document.querySelector('.backup-dialog').clientWidth`)); await call('Emulation.clearDeviceMetricsOverride');
    fault('during-resource-pause'); await button('确认恢复为副本', '.backup-dialog'); await ready('during-resource-pause');
    const intents = fs.readdirSync(path.join(root, 'backups-v2')).filter(n => n.endsWith('.intent')); check('full fixed intent precedes first resource write', intents.length === 1); const intent = read(path.join(root, 'backups-v2', intents[0]));
    expected.restoreId = intent.id; expected.targetAppId = appId; expected.targetRoot = root; expected.intent = intent; save('expected', expected);
    check('partial resource write exposes no documents or receipts', (await rows('SELECT * FROM notes')).length === 0 && (await rows('SELECT * FROM document_backup_restores')).length === 0); await shot('83-resource-write-before-kill');
  } else if (phase === 'rollback-interrupt' || phase === 'response-interrupt') {
    check('prior interrupted batch has zero visible documents and zero receipts', (await rows('SELECT * FROM notes')).length === 0 && (await rows('SELECT * FROM document_backup_restores')).length === 0);
    await backup(); await until(`document.querySelector('[data-restore-id="${expected.restoreId}"]')?.textContent.includes('尚未提交')`);
    fault(phase === 'rollback-interrupt' ? 'before-commit-pause' : 'after-commit-pause'); await button('重试原恢复', '.backup-dialog'); await ready(phase === 'rollback-interrupt' ? 'before-commit-pause' : 'after-commit-pause');
    if (phase === 'rollback-interrupt') check('separate reader still sees zero documents before SQLite COMMIT', (await rows('SELECT * FROM notes')).length === 0);
    else {
      check('commit succeeded before the response was released', (await rows('SELECT * FROM notes')).length === expected.manifest.tables.notes.length && (await rows('SELECT * FROM document_backup_restores')).length === 1);
      await execute('ALTER TABLE document_backup_restores RENAME TO t12_receipts_offline');
    }
    await shot(phase === 'rollback-interrupt' ? '84-before-commit-kill' : '85-after-commit-response-kill');
  } else if (phase === 'verify' || phase === 'restart') {
    fault(''); await backup();
    if (phase === 'verify') {
      await until(`document.querySelector('[data-restore-id="${expected.restoreId}"]')?.textContent.includes('未知')`); check('restarted unreadable receipt remains unknown and cannot create a new restore', await evaluate(`document.querySelector('[data-backup-phase]').dataset.backupPhase==='unknown'&&[...document.querySelectorAll('.backup-actions button')].every(b=>b.disabled)`)); await shot('86-restarted-receipt-unknown');
      await execute('ALTER TABLE t12_receipts_offline RENAME TO document_backup_restores'); await button('核对持久回执', '.backup-dialog');
    }
    await until(`document.querySelector('[data-restore-id="${expected.restoreId}"]')?.textContent.includes('恢复完成')`);
    const receipts = await rows('SELECT * FROM document_backup_restores'), count = expected.manifest.tables.notes.length;
    check('new process confirms exactly one batch receipt without duplicate copies', receipts.length === 1 && (await rows('SELECT * FROM notes')).length === count);
    const result = JSON.parse(receipts[0].result_json), mapping = result.mapping; check('persistent mapping equals the original fixed intent', isDeepStrictEqual(mapping, expected.intent.mapping));
    const mainId = mapping.notes[expected.mainId], main = await note(mainId);
    expected.restoredMain = mainId; expected.mapping = mapping; save('expected', expected);
    await closeBackup(); await choose('当前项目', mapping.projects[expected.projectId]); await openTitle('T12 UI 主文档');
    check('restored body retains BOM/FEFF/CRLF and source text', JSON.parse(main.content_json).source.startsWith('\uFEFF') && JSON.parse(main.content_json).textFormat.bom && JSON.parse(main.content_json).textFormat.eol === 'crlf');
    check('restored current folder/favorite displayed in UI', await evaluate(`document.querySelector('select[aria-label="当前文档文件夹"]').value===${JSON.stringify(mapping.folders[expected.folderId])}&&document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true'`));
    await button('分栏'); await until(`!!document.querySelector('.managed-resource-image')`); await evaluate(`document.querySelector('.managed-resource-image').scrollIntoView({block:'center'})`); await until(`document.querySelector('.managed-resource-image img')?.naturalWidth>0`); check('portable current managed image really decodes without source grants', true);
    await button('历史版本'); await until(`!!document.querySelector('[data-history-revision]')`); const histories = await rows('SELECT * FROM note_versions WHERE note_id=? ORDER BY revision', [mainId]); const withHistorical = histories.find(h => JSON.parse(h.content_json).source.includes('mosaicmind-resource:') && JSON.parse(h.content_json).source.includes('history'));
    const historical = withHistorical ?? histories.find(h => JSON.parse(h.content_json).source.includes('history-only')) ?? histories.find(h => (JSON.parse(h.content_json).source.match(/mosaicmind-resource:/g) ?? []).length >= 3);
    check('retained history really contains the historical-only attachment', !!historical);
    await evaluate(`document.querySelector('[data-history-revision="${historical.revision}"]').click()`); await button('安全预览', '.note-history-dialog'); await until(`!!document.querySelector('.history-preview .markdown-preview-body')`);
    check('retained history has portable historical-only resource authority', (await rows('SELECT * FROM document_backup_resources WHERE note_id=?', [mainId])).length === 2);
    if (phase === 'verify') {
      const beforeRestore = await note(mainId);
      await button('恢复此版本为新修订…', '.note-history-dialog'); await button('确认恢复为新修订', '.note-history-dialog'); await noDialog();
      await until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
      const restored = await note(mainId);
      check('real UI history restore reads valid portable resources and adds exactly the next revision', restored.revision === beforeRestore.revision + 1 && isDeepStrictEqual(JSON.parse(restored.content_json), JSON.parse(historical.content_json)));
    } else { await button('返回编辑', '.note-history-dialog'); await noDialog(); }
    if (phase === 'verify') {
      await button('源码'); const previous = await note(mainId); await bodyInput('恢复后 UI 再编辑 🧩 e\u0301  '); const after = await note(mainId); check('restored copy saves normally at the next revision', after.revision === previous.revision + 1); expected.afterEdit = after;
      fs.writeFileSync(path.join(output, 'export-pick.json'), JSON.stringify(path.resolve(output, 'restored-export'))); await click('导出当前 Markdown'); await button('导出文档及资源', '.export-dialog'); await until(`document.querySelector('.export-dialog')?.textContent.includes('暂存校验完成')`);
      check('T9 explains the deliberately external URL and requires partial-export confirmation', await evaluate(`document.querySelector('.export-dialog').textContent.includes('外部、相对')`));
      await button('确认部分导出（附问题清单）', '.export-dialog'); await until(`document.querySelector('[data-export-phase]')?.dataset.exportPhase==='partial'`); await shot('87-restored-edit-and-export'); await button('关闭导出结果', '.export-dialog'); await noDialog();
      const exported = path.join(output, 'restored-export');
      check('T9 really publishes restored local resource bytes and explicit external-link issue', fs.existsSync(path.join(exported,'document.md')) && fs.existsSync(path.join(exported,'issues.json')) && fs.readdirSync(exported).some(n => !['document.md','issues.json'].includes(n)));
      const report = read(path.join(exported,'issues.json'));
      check('T9 physically reexports both current-image and formerly historical-only bytes', expected.sourceFiles.every(f => report.files.some(p => p.sha256 === f.sha256 && hash(fs.readFileSync(path.join(exported,p.name))) === f.sha256)));
      // Negative authorization probe, separate from the real UI acceptance above.
      const logical = (await rows('SELECT id FROM document_backup_resources WHERE note_id=?', [mainId]))[0].id;
      const denied = await evaluate(`window.__TAURI_INTERNALS__.invoke('verify_document_resource',{noteId:${JSON.stringify(mapping.notes[expected.legacyId])},id:${JSON.stringify(logical)}}).then(()=>false,()=>true)`); check('unrelated restored document cannot read a resource by ID', denied);
      const repeat = await invoke('confirm_document_restore', { id: expected.restoreId }); check('same fixed native retry returns the receipt without duplicate copies', repeat.phase === 'restored' && (await rows('SELECT * FROM notes')).length === count);
    } else check('new process retains the exact later UI edit', isDeepStrictEqual(await note(mainId), expected.afterEdit));
    save('expected', expected); await shot('88-restarted-restored-source');
  }
  check('no uncaught Release runtime errors', errors.length === 0, errors);
  save(`phase-${phase}-results`, { passed: true, appId, pid, checks, errors }); console.log(JSON.stringify({ phase, passed: true, checks: checks.length }));
} catch (error) { save(`phase-${phase}-results`, { passed: false, appId, pid, error: String(error), checks, errors }); try { await shot(`failure-${phase}`); save(`failure-${phase}`, await evaluate(`({text:document.body.innerText,dialogs:[...document.querySelectorAll('dialog[open]')].map(n=>n.outerHTML)})`)); } catch {} throw error;
} finally { for (const p of pending.values()) clearTimeout(p.timer); socket.close(); }
