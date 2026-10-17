import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export function prepareImportFixtures(output) {
  const root = path.resolve(output, 'source-files'); fs.mkdirSync(root, { recursive: true });
  const definitions = [
    ['中文 🧩 LF.md', '---\ntitle: 保留原块\n---\n\n# 中文 🧩 e\u0301  \n\t缩进  \n```custom\n# literal\n```\n[引用][id]\n[id]: ./相邻.md\n![附件](./相邻.png)\n![远程](https://markdown-t7.invalid/image.png)\n<script>window.__t7Pwned=1</script>\n:::未知\n'],
    ['BOM CRLF.md', '\uFEFF# CRLF\r\n\r\n尾随  \r\n'],
    ['空文件.md', ''], ['只有 BOM.md', '\uFEFF'], ['正文 FEFF 无末尾.md', '\uFEFF\uFEFF中文 e\u0301 🧩 无末尾'],
    ['a/同名.md', '同名 A\n'], ['b/同名.md', '同名 B'], ['写入重试.md', '数据库失败后原请求重试\n'],
    ['非法 UTF8.md', Buffer.from([0xff, 0xc0, 0xaf])], ['混合换行.md', '第一行\r\n第二行\n'], ['错误类型.txt', '不能作为文档导入'],
  ];
  const files = definitions.map(([relative, contents]) => {
    const filename = path.join(root, relative); fs.mkdirSync(path.dirname(filename), { recursive: true }); fs.writeFileSync(filename, contents);
    return { filename, relative, originalHex: fs.readFileSync(filename).toString('hex') };
  });
  const huge = path.join(root, '超限.md'); const fd = fs.openSync(huge, 'w'); fs.ftruncateSync(fd, 1024 * 1024 + 1); fs.closeSync(fd);
  files.push({ filename: huge, relative: '超限.md', originalHex: null, originalSha256: hash(fs.readFileSync(huge)) });
  const missing = path.join(root, '不存在.md');
  const manifest = [...files.map(f => f.filename), missing, files[0].filename]; // native deduplication
  fs.writeFileSync(path.join(output, 'native-selection.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(output, 'import-fixtures.json'), JSON.stringify({ root, files, missing, manifest }, null, 2));
}

export async function importChecks(ctx) {
  const { evaluate, call, check, click, key, input, until, screenshot, rows, execute, saved, editorSource, editorView, openTitle, title, nativeSize, output, organization } = ctx;
  const fixtures = JSON.parse(fs.readFileSync(path.join(output, 'import-fixtures.json'), 'utf8'));
  const manifest = path.join(output, 'native-selection.json');
  const button = text => evaluate(`[...document.querySelectorAll('button')].find(n=>n.textContent===${JSON.stringify(text)}).click()`);
  const choose = (label, value) => evaluate(`(() => { const n=document.querySelector('select[aria-label=${JSON.stringify(label)}]'); n.value=${JSON.stringify(value)}; n.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const dialog = () => until('!!document.querySelector(".markdown-import-dialog[open]")');
  const result = () => until(`document.querySelector('.markdown-import-dialog')?.textContent.includes('本次结果')`);
  const closeResults = async () => {
    await button('关闭结果');
    await until(`!document.querySelector('.markdown-import-dialog') && !!document.querySelector('button[aria-label="导入 Markdown 文档"]:not(:disabled)')`);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
  };
  const uiItems = () => evaluate(`[...document.querySelectorAll('.markdown-import-results li')].map(n=>({label:n.querySelector('strong').textContent,directory:n.querySelector('[data-source-context]')?.textContent,status:n.getAttribute('data-import-status'),id:[...n.querySelectorAll('small')].find(s=>s.textContent.startsWith('文档 ID：'))?.textContent.replace('文档 ID：',''),error:n.querySelector('[role=alert]')?.textContent}))`);
  const selectAndConfirm = async () => { await click('导入 Markdown 文档'); await dialog(); await button('确认导入'); await result(); };
  const before = (await rows('SELECT count(*) AS value FROM notes'))[0].value;
  await evaluate(`window.__t7Editor=${editorView}; window.__t7Editor.dispatch({selection:{anchor:3,head:8}}); window.__t7Selection=window.__t7Editor.state.selection.toJSON()`);
  fs.writeFileSync(manifest, '[]'); await click('导入 Markdown 文档');
  await until(`!!document.querySelector('button[aria-label="导入 Markdown 文档"]:not(:disabled)')`);
  check('T7 native-selection cancellation creates nothing and keeps the actual editor and selection', (await rows('SELECT count(*) AS value FROM notes'))[0].value === before && await evaluate(`${editorView}===window.__t7Editor && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t7Selection)`));
  let refused = false; try { await ctx.evaluate(`window.__TAURI_INTERNALS__.invoke('read_selected_markdown',{token:'../../secret.md'})`); } catch { refused = true; }
  check('T7 native reader rejects caller-supplied paths without a selection token', refused);
  fs.writeFileSync(manifest, JSON.stringify(fixtures.manifest));
  await choose('当前项目', organization.projectId); await until(`document.querySelector('select[aria-label="文件夹筛选"]').options.length>=3`);
  await choose('文件夹筛选', organization.projectFolderId);
  await execute("CREATE TRIGGER t7_import_failure BEFORE INSERT ON note_operations WHEN json_extract(NEW.request_json,'$.kind')='import' AND json_extract(NEW.request_json,'$.title')='写入重试' BEGIN SELECT RAISE(ABORT,'t7_simulated_write_failure'); END");
  // Keep a failing active draft while importing to another, fixed project/folder.
  const main = (await rows('SELECT * FROM notes WHERE title=$1', [title]))[0];
  await execute(`CREATE TRIGGER t7_active_failure BEFORE UPDATE ON notes WHEN OLD.id='${main.id}' BEGIN SELECT RAISE(ABORT,'t7_active_failure'); END`);
  await evaluate(`${editorView}.focus()`); await key('End', 'End', 2); await call('Input.insertText', { text: 'T7 未保存草稿' });
  await until(`document.querySelector('.statusbar').textContent.includes('保存失败')`);
  const activeDraft = await evaluate(editorSource);
  await evaluate(`window.__t7Editor=${editorView}; window.__t7Selection=${editorView}.state.selection.toJSON(); window.__t7Scroll=${editorView}.scrollDOM.scrollTop`);
  await click('导入 Markdown 文档'); await dialog();
  check('T7 pre-write UI explicitly declares fixed project/folder, strict UTF-8 and rejected mixed EOL policy', await evaluate(`document.querySelector('.markdown-import-dialog').textContent.includes('目标已固定') && document.querySelector('.import-policy').textContent.includes('混合换行')`) && (await rows('SELECT count(*) AS value FROM notes'))[0].value === before);
  await button('确认导入'); await result();
  let items = await uiItems();
  check('T7 real native files produce per-file partial results; duplicate selection is deduplicated', items.length === 13 && items.filter(i => i.status === '成功').length === 7 && items.filter(i => i.status === '失败').length === 6, items);
  check('T7 failures distinguish encoding, newline policy, native type/size/read and database stages', items.some(i => i.error?.includes('编码：')) && items.some(i => i.error?.includes('混合换行')) && items.some(i => i.error?.includes('数据库写入')) && items.some(i => i.error?.includes('1 MiB')) && items.some(i => i.error?.includes('只接受 .md')) && items.some(i => i.error?.includes('不存在')));
  check('T7 import preserves failing current draft, actual CM instance, selection and scroll', await evaluate(`${editorView}===window.__t7Editor && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t7Selection) && ${editorView}.scrollDOM.scrollTop===window.__t7Scroll`) && await evaluate(editorSource) === activeDraft);
  await screenshot('30-t7-partial-results');
  for (const fixture of fixtures.files) {
    const actual = fs.readFileSync(fixture.filename);
    check('T7 source file unchanged by import: ' + fixture.relative, fixture.originalHex === null ? hash(actual) === fixture.originalSha256 : actual.toString('hex') === fixture.originalHex);
  }
  await evaluate(`document.querySelector('.markdown-import-results li button').click()`);
  await until(`document.querySelector('.markdown-import-dialog')?.textContent.includes('打开结果失败')`);
  check('T7 opening an import result is blocked by the active failed-save navigation guard', await evaluate(editorSource) === activeDraft && await evaluate(`${editorView}===window.__t7Editor`));
  const mappingBefore = items.filter(i => i.status === '成功').map(i => [i.label, i.id]);
  // Test harness repairs exactly the invalid fixture; the app never writes source files.
  const invalid = fixtures.files.find(f => f.relative === '非法 UTF8.md'); fs.writeFileSync(invalid.filename, '修复后的 UTF-8 中文 🧩'); invalid.repairedHex = fs.readFileSync(invalid.filename).toString('hex');
  await execute('DROP TRIGGER t7_import_failure');
  await button('重试失败 / 未确认项'); await result(); items = await uiItems();
  check('T7 retry imports only failed files, preserving successful IDs and same-name distinct mappings', items.filter(i => i.status === '成功').length === 9 && mappingBefore.every(([label, id]) => items.some(i => i.label === label && i.id === id)) && new Set(items.filter(i => i.status === '成功' && i.label.includes('同名')).map(i => i.id)).size === 2);
  const imports = [];
  for (const item of items.filter(i => i.status === '成功')) {
    const row = (await rows('SELECT n.*,o.folder_id,o.favorite FROM notes n JOIN note_organization o ON o.note_id=n.id WHERE n.id=$1', [item.id]))[0];
    const filename = fixtures.files.find(f => item.label.endsWith(' · ' + path.basename(f.filename)) && (path.basename(f.filename) !== '同名.md' || JSON.parse(row.content_json).source === fs.readFileSync(f.filename, 'utf8')))?.filename;
    const bytes = fs.readFileSync(filename); const raw = bytes.toString('utf8'), bom = raw.startsWith('\uFEFF'), source = bom ? raw.slice(1) : raw;
    check('T7 full source, BOM, EOL, index and fixed target: ' + item.label, JSON.parse(row.content_json).source === source && row.plain_text === source && JSON.stringify(JSON.parse(row.content_json).textFormat) === JSON.stringify({ encoding: 'utf-8', bom, eol: source.includes('\r\n') ? 'crlf' : 'lf' }) && row.project_id === organization.projectId && row.folder_id === organization.projectFolderId);
    imports.push({ id: item.id, filename, originalSource: source, source, textFormat: JSON.parse(row.content_json).textFormat, projectId: row.project_id, folderId: row.folder_id, favorite: false, fileSha256: hash(bytes) });
  }
  check('T7 failed imports leave no empty note or receipt', (await rows("SELECT count(*) AS value FROM note_operations WHERE json_extract(request_json,'$.kind')='import'"))[0].value === 9 && (await rows('SELECT count(*) AS value FROM notes'))[0].value === before + 9);
  nativeSize(760, 560); await screenshot('31-t7-dark-760x560');
  check('T7 minimum-window dialog is scrollable, bounded and keyboard focused', await evaluate(`(() => { const d=document.querySelector('.markdown-import-dialog'),r=d.getBoundingClientRect(); return r.width<=innerWidth && r.height<=innerHeight && d.contains(document.activeElement) && document.documentElement.scrollWidth<=innerWidth; })()`));
  await key('Tab', 'Tab'); check('T7 dialog keyboard Tab keeps focus visible', await evaluate(`document.querySelector('.markdown-import-dialog').contains(document.activeElement) && getComputedStyle(document.activeElement).outlineStyle!=='none'`));
  await button('返回编辑');
  check('T7 both import entries are actually visible without overlapping inside the minimum-window toolbar', await evaluate(`(() => {const buttons=['查看 Markdown 导入','导入素材'].map(label=>document.querySelector('button[aria-label="'+label+'"]'));return buttons.every(n=>{const r=n.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=document.querySelector('.topbar').getBoundingClientRect().bottom && n.scrollWidth<=n.clientWidth;}) && buttons[0].getBoundingClientRect().right<=buttons[1].getBoundingClientRect().left;})()`));
  await click('切换浅色主题'); await click('查看 Markdown 导入'); await screenshot('32-t7-light-760x560'); await button('返回编辑'); await click('切换深色主题'); nativeSize(1600, 900);
  await execute('DROP TRIGGER t7_active_failure'); await evaluate(`${editorView}.focus()`); await key('s', 'KeyS', 2); await saved();
  // Undo only this test draft, keeping the original T4/T5/T6 full-source restart fixture intact.
  await evaluate(`${editorView}.focus()`); await key('z', 'KeyZ', 2); await saved();
  check('T7 import did not clear current undo history', await evaluate(editorSource) === JSON.parse(main.content_json).source);
  await click('查看 Markdown 导入'); await closeResults();
  const editable = imports.find(i => i.filename.endsWith('中文 🧩 LF.md'));
  await openTitle('中文 🧩 LF'); await evaluate(`${editorView}.focus()`); await key('End', 'End', 2); await call('Input.insertText', { text: 'T7 导入后编辑 🧩  \n' }); await saved(); editable.source += 'T7 导入后编辑 🧩  \n';
  await button('收藏文档'); await until(`document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true' && !document.querySelector('.current-organization button').disabled`);
  editable.favorite = true; await choose('当前文档文件夹', '__none'); await until(`!document.querySelector('select[aria-label="当前文档文件夹"]').disabled`); editable.folderId = null;
  await choose('文件夹筛选', '__all'); await input('.search-field input', 'T7 导入后编辑'); await until(`document.querySelectorAll('.note-list-item').length===1 && document.querySelector('.note-list-item').getAttribute('aria-label')==='中文 🧩 LF'`);
  check('T7 imported content can be edited, saved, searched, moved and favorited through real UI', JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [editable.id]))[0].content_json).source === editable.source);
  check('T7 imported resources never become active image/script elements', await evaluate(`!window.__t7Pwned && !document.querySelector('.markdown-preview-body img,.markdown-preview-body script')`));
  // A separate UI batch tests stopping outstanding files. No direct repository/SQL import.
  const cancelFiles = Array.from({ length: 20 }, (_, i) => { const f = path.join(fixtures.root, `取消-${i}.md`); fs.writeFileSync(f, '取消样本 ' + i); return f; });
  fs.writeFileSync(manifest, JSON.stringify(cancelFiles));
  await click('导入 Markdown 文档'); await dialog(); await button('确认导入');
  await evaluate(`[...document.querySelectorAll('button')].find(n=>n.textContent==='停止后续文件')?.click()`); await result();
  const canceled = await uiItems();
  check('T7 cancel accurately preserves committed files and marks outstanding items cancelled', canceled.some(i => i.status === '已取消') && canceled.filter(i => i.status === '成功').length === (await rows("SELECT id FROM notes WHERE title LIKE '取消-%'")).length && canceled.every(i => ['成功','已取消'].includes(i.status)));
  const cancellation = [];
  for (const item of canceled.filter(i => i.status === '成功')) { const row = (await rows('SELECT * FROM notes WHERE id=$1', [item.id]))[0]; cancellation.push({ id: item.id, source: JSON.parse(row.content_json).source, projectId: row.project_id }); }
  await closeResults();
  // Return to the original document/scope for the inherited close/restart assertions.
  await choose('当前项目', '__unassigned'); await openTitle(title); await saved();
  check('T7 returning from result dialogs preserves the complete original document', await evaluate(editorSource) === JSON.parse(main.content_json).source);
  fs.writeFileSync(path.join(output, 'import-fixtures.json'), JSON.stringify({ ...fixtures, cancelFiles }, null, 2));
  return { imports, cancellation, mapping: items, target: { projectId: organization.projectId, folderId: organization.projectFolderId }, driverBoundary: 'Actual UI entry and confirmation; only the OS file-picker result is supplied through an environment manifest gated to this isolated T7 app identifier. Native authorization, byte reads, UTF-8 decoding, UI batch state and repository receipts run normally. CDP input is not real IME.' };
}

export async function restartImportChecks({ evaluate, check, rows, until, screenshot, openTitle, editorSource, output, mainTitle }) {
  const expected = JSON.parse(fs.readFileSync(path.join(output, 'import-expected.json'), 'utf8'));
  for (const item of expected.imports) {
    const row = (await rows('SELECT n.*,o.folder_id,o.favorite FROM notes n JOIN note_organization o ON o.note_id=n.id WHERE n.id=$1', [item.id]))[0];
    check('T7 process restart full source, index, format and organization: ' + path.basename(item.filename), JSON.parse(row.content_json).source === item.source && row.plain_text === item.source && JSON.stringify(JSON.parse(row.content_json).textFormat) === JSON.stringify(item.textFormat) && row.project_id === item.projectId && row.folder_id === item.folderId && !!row.favorite === item.favorite && hash(fs.readFileSync(item.filename)) === item.fileSha256);
  }
  const select = expected.imports.find(i => i.favorite);
  await evaluate(`(() => { const n=document.querySelector('select[aria-label="当前项目"]'); n.value=${JSON.stringify(select.projectId)}; n.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await openTitle('中文 🧩 LF'); await until('!!document.querySelector(".cm-content")');
  check('T7 restarted UI opens the complete imported and edited source', await evaluate(editorSource) === select.source);
  await screenshot('33-t7-restarted-import');
  await evaluate(`(() => { const n=document.querySelector('select[aria-label="当前项目"]'); n.value='__unassigned'; n.dispatchEvent(new Event('change',{bubbles:true})); })()`); await openTitle(mainTitle);
}

if (process.argv[2] === '--prepare') prepareImportFixtures(process.argv[3]);
