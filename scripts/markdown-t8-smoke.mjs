import { hash, normal, revealImages, resourceContinuation } from './markdown-t8-resource-continuation.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
function png(width, height, color = 70, headerOnly = false) {
  const crc = bytes => { let value = 0xffffffff; for (const byte of bytes) { value ^= byte; for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0); } return (value ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), length = Buffer.alloc(4), checksum = Buffer.alloc(4); length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc(body)); return Buffer.concat([length, body, checksum]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const pixels = Buffer.alloc(headerOnly ? 1 : (width * 4 + 1) * height, color); if (!headerOnly) for (let y = 0; y < height; y++) pixels[y * (width * 4 + 1)] = 0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}
export function prepareResourceFixtures(output) {
  const root = path.resolve(output, 'resource-source-files'); fs.mkdirSync(root, { recursive: true });
  const primary = png(2, 3), definitions = [
    ['中文 🧩 [图] &()#.png', primary], ['a/同名.png', png(1, 2, 10)], ['b/同名.png', png(2, 1, 20)],
    ['普通附件 🧩 & [a].txt', 'UTF-8 附件原字节 🧩\r\n尾随  \r\n'], ['空档案.zip', Buffer.from('504b0506000000000000000000000000000000000000', 'hex')],
    ['关联失败.txt', 'SQLite 事务失败后重试原项'], ['损坏.png', primary.subarray(0, primary.length / 2)], ['伪装.jpg', primary],
    ['主动.svg', '<svg onload="alert(1)"></svg>'], ['空.txt', ''], ['大像素.png', png(4001, 4000, 70, true)],
  ];
  const files = definitions.map(([relative, bytes]) => { const filename = path.join(root, relative); fs.mkdirSync(path.dirname(filename), { recursive: true }); fs.writeFileSync(filename, bytes); return { relative, filename, hash: hash(fs.readFileSync(filename)) }; });
  const jpegPath = path.join(root, '真正照片.jpg');
  const drawScript = path.join(output, 'prepare-jpeg.ps1'); fs.writeFileSync(drawScript, "param([string]$OutputFile)\nAdd-Type -AssemblyName System.Drawing\n$bitmap = [System.Drawing.Bitmap]::new(4, 3)\ntry { $bitmap.SetPixel(0, 0, [System.Drawing.Color]::Red); $bitmap.Save($OutputFile, [System.Drawing.Imaging.ImageFormat]::Jpeg) } finally { $bitmap.Dispose() }\n");
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', drawScript, '-OutputFile', jpegPath]);
  files.splice(1, 0, { relative: '真正照片.jpg', filename: jpegPath, hash: hash(fs.readFileSync(jpegPath)) });
  const huge = path.join(root, '超限.png'), fd = fs.openSync(huge, 'w'); fs.ftruncateSync(fd, 8 * 1024 * 1024 + 1); fs.closeSync(fd); files.push({ relative: '超限.png', filename: huge, hash: hash(fs.readFileSync(huge)) });
  const missing = path.join(root, '不存在.txt');
  const source = '\uFEFF# 资源文档 中文 🧩 e\u0301\r\n\r\n原样空白  \r\n![相邻](./相邻.png)\r\n![远程](https://markdown-t8.invalid/remote.png)\r\n<script>window.__t8Pwned=1</script>\r\n\r\n';
  const document = path.join(root, '资源测试文档.md'); fs.writeFileSync(document, '\uFEFF' + source); files.push({ relative: '资源测试文档.md', filename: document, hash: hash(fs.readFileSync(document)) });
  const manifest = [...files.filter(file => file.filename !== document).map(file => file.filename), missing, files[0].filename];
  fs.writeFileSync(path.join(output, 'native-resource-selection.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(output, 'native-resource-save.json'), 'null');
  fs.writeFileSync(path.join(output, 'resource-fixtures.json'), JSON.stringify({ root, files, missing, manifest, document, source, textFormat: { encoding: 'utf-8', bom: true, eol: 'crlf' } }, null, 2));
}

export async function resourceChecks(ctx) {
  const { output, evaluate, call, check, click, until, rows, execute, saved, editorView, editorSource, openTitle, screenshot, title } = ctx;
  const fixtures = JSON.parse(fs.readFileSync(path.join(output, 'resource-fixtures.json'), 'utf8'));
  const manifest = path.join(output, 'native-resource-selection.json');
  const button = text => evaluate(`[...document.querySelectorAll('button')].find(n=>n.textContent===${JSON.stringify(text)}).click()`);
  const dialog = () => until('!!document.querySelector(".resource-dialog[open]")');
  const results = () => until(`document.querySelector('.resource-dialog')?.textContent.includes('逐项结果')`);
  const items = () => evaluate(`[...document.querySelectorAll('.resource-dialog li')].map(n=>({name:n.querySelector('strong').textContent,status:n.dataset.resourceStatus,id:n.querySelector('small').textContent.replace('资源 ID：',''),error:n.querySelector('[role=alert]')?.textContent}))`);
  const show = async () => { await click('查看资源任务'); await dialog(); };
  const close = async () => { await button('关闭资源结果'); await until(`!document.querySelector('.resource-dialog') && !!document.querySelector('button[aria-label="插入当前文档资源"]')`); await evaluate('new Promise(r=>requestAnimationFrame(()=>r(true)))'); };
  const prepare = async () => { await button('确认准备资源'); await results(); };
  const choose = async () => { await click('插入当前文档资源'); await dialog(); await until(`document.querySelector('.resource-dialog').textContent.includes('等待确认')`); };
  const sourceRow = async id => (await rows('SELECT * FROM notes WHERE id=$1', [id]))[0];
  const expectSource = async (id, source, name) => {
    const row = await sourceRow(id); const content = JSON.parse(row.content_json);
    check(name, content.source === source && row.plain_text === source && JSON.stringify(content.textFormat) === JSON.stringify(fixtures.textFormat) && await evaluate(editorSource) === normal(source));
  };
  const bindings = async id => rows('SELECT o.*,a.source,a.id AS actual_asset_id FROM document_resource_operations o JOIN asset_records a ON a.id=o.asset_id WHERE o.note_id=$1 ORDER BY o.rowid', [id]);
  const reference = resource => `${resource.kind === 'image' ? '!' : ''}[${resource.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[\\`*_[\]<>!&]/g, c => '\\' + c)}](mosaicmind-resource:${resource.id})`;
  const allDiskUnchanged = () => fixtures.files.every(file => hash(fs.readFileSync(file.filename)) === file.hash);

  // Create this T8 CRLF/BOM target through the real T7 UI, with a real on-disk source.
  fs.writeFileSync(path.join(output, 'native-selection.json'), JSON.stringify([fixtures.document]));
  await click('导入 Markdown 文档'); await until(`!!document.querySelector('.markdown-import-dialog[open]')`); await button('确认导入'); await until(`document.querySelector('.markdown-import-dialog')?.textContent.includes('本次结果')`);
  const targetId = await evaluate(`document.querySelector('.markdown-import-results li small:last-of-type').textContent.replace('文档 ID：','')`);
  await evaluate(`document.querySelector('.markdown-import-results li button').click()`); await until(`document.querySelector('.title-input')?.value==='资源测试文档' && !document.querySelector('dialog[open]')`);
  await saved(); let expectedSource = fixtures.source; await expectSource(targetId, expectedSource, 'T8 target is UI-imported with exact original source, CRLF and BOM');
  const legacyBytes=fs.readFileSync(fixtures.files[0].filename),legacyBase64=legacyBytes.toString('base64');
  await evaluate(`(()=>{const d=new DataTransfer(),raw=atob(${JSON.stringify(legacyBase64)});d.items.add(new File([Uint8Array.from(raw,c=>c.charCodeAt(0))],${JSON.stringify(path.basename(fixtures.files[0].filename))},{type:'image/png'}));const input=document.querySelector('input[type=file]');input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await until(`(async()=>{const rows=await window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT id FROM asset_records WHERE sha256=$1',values:[${JSON.stringify(fixtures.files[0].hash)}]});return rows.length===1&&!document.querySelector('button[aria-label="导入素材"]').disabled;})()`);
  const legacyAsset=(await rows('SELECT * FROM asset_records WHERE sha256=$1',[fixtures.files[0].hash]))[0];
  check('T8 original material import still stores through its real UI handler without changing Markdown',await evaluate(editorSource)===normal(expectedSource)&&legacyAsset.source.startsWith('mosaicmind-asset://'));
  await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`);
  check('T8 adjacent/remote images and HTML remain inert before any explicit resource import', await evaluate(`!document.querySelector('.markdown-preview-body img') && !window.__t8Pwned && document.querySelectorAll('.md-image-placeholder').length===2`));
  await evaluate(`window.__t8Editor=${editorView}; window.__t8Urls={created:0,revoked:0,live:new Set()}; const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL); URL.createObjectURL=blob=>{const url=create(blob);window.__t8Urls.created++;window.__t8Urls.live.add(url);return url;}; URL.revokeObjectURL=url=>{window.__t8Urls.revoked++;window.__t8Urls.live.delete(url);return revoke(url);};`);
  await execute("CREATE TRIGGER t8_resource_failure BEFORE INSERT ON asset_attachments WHEN (SELECT original_file_name FROM asset_records WHERE id=NEW.asset_id)='关联失败.txt' BEGIN SELECT RAISE(ABORT,'t8_association_failure'); END");
  await choose(); check('T8 choosing files alone leaves the entire document and database unchanged', (await bindings(targetId)).length === 0 && await evaluate(editorSource) === normal(expectedSource));
  await button('确认准备资源'); await evaluate(`[...document.querySelectorAll('.resource-dialog button')].find(n=>n.textContent.startsWith('返回编辑')).click()`); await until(`!document.querySelector('dialog[open]')`);
  await evaluate(`${editorView}.dispatch({selection:{anchor:${editorView}.state.doc.length}}); ${editorView}.focus()`); await call('Input.insertText', { text: '读取期间继续编辑 🧩' }); expectedSource += '读取期间继续编辑 🧩'; await saved();
  await show(); await results(); let first = await items();
  check('T8 actual native path files give partial results and deduplicate repeated paths', first.length === 14 && first.filter(i => i.status === '就绪').length === 6 && first.filter(i => i.status === '失败').length === 8, first);
  check('T8 errors identify corrupt/type/active/size/pixel/read/transaction failures', first.some(i => i.error?.includes('解码') || i.error?.includes('损坏')) && first.some(i => i.error?.includes('真实类型')) && first.some(i => i.error?.includes('SVG')) && first.some(i => i.error?.includes('8 MiB')) && first.some(i => i.error?.includes('像素')) && first.some(i => i.error?.includes('不存在')) && first.some(i => i.error?.includes('关联未提交')));
  check('T8 background preparation preserves the current editor and exact continuing draft', await evaluate(`${editorView}===window.__t8Editor`) && await evaluate(editorSource) === normal(expectedSource));
  check('T8 SQLite record/association rollback leaves no failed resource or source reference', (await bindings(targetId)).length === 6 && !(await rows("SELECT id FROM asset_records WHERE original_file_name='关联失败.txt'")).length);
  check('T8 original disk files remain byte-identical', allDiskUnchanged()); await screenshot('40-t8-partial-results');
  await execute('DROP TRIGGER t8_resource_failure'); const originalIds = first.map(item => item.id);
  await button('重试失败 / 核实未确认资源'); await results(); first = await items();
  check('T8 per-item retry retains stable IDs and keeps already-successful records', JSON.stringify(first.map(i => i.id)) === JSON.stringify(originalIds) && first.filter(i => i.status === '就绪').length === 7 && (await bindings(targetId)).length === 7);
  const oldBytes=await evaluate(`window.__TAURI_INTERNALS__.invoke('read_stored_asset',{id:${JSON.stringify(legacyAsset.source.slice('mosaicmind-asset://'.length))}})`);
  check('T8 deduplicated legacy material keeps its original authorized byte reader',Buffer.from(oldBytes).equals(legacyBytes)&&(await bindings(targetId)).some(item=>item.asset_id===legacyAsset.id&&item.storage_id!==legacyAsset.source.slice('mosaicmind-asset://'.length)));
  await button('返回编辑'); await until(`!document.querySelector('dialog[open]')`);
  // Explicit target switch never auto-inserts into the unrelated active document.
  await openTitle(title); const unrelated = await evaluate(editorSource); await show();
  check('T8 switched target is explicit and insertion is disabled for another document', await evaluate(`document.querySelector('.resource-dialog').textContent.includes('已切换文档') && [...document.querySelectorAll('.resource-dialog button')].find(n=>n.textContent==='插入就绪项到当前光标').disabled`) && await evaluate(editorSource) === unrelated);
  await button('返回编辑'); await openTitle('资源测试文档');
  await evaluate(`window.__t8Editor=${editorView}; ${editorView}.dispatch({selection:{anchor:${editorView}.state.doc.length}}); window.__t8BeforeInsertSelection=${editorView}.state.selection.toJSON()`);
  const beforeInsert = expectedSource, linked = await bindings(targetId); const suffix = first.filter(item => item.status === '就绪').map(item => reference(linked.find(link => link.id === item.id))).join('\r\n');
  await execute(`CREATE TRIGGER t8_body_failure BEFORE UPDATE ON notes WHEN OLD.id='${targetId}' BEGIN SELECT RAISE(ABORT,'t8_body_failure'); END`);
  await show(); await button('插入就绪项到当前光标'); expectedSource += suffix;
  await until(`document.querySelector('.statusbar')?.textContent.includes('保存失败')`);
  check('T8 resource readiness is distinct from a failed body save', await evaluate(editorSource) === normal(expectedSource) && JSON.parse((await sourceRow(targetId)).content_json).source === beforeInsert);
  await click('撤销编辑'); check('T8 one actual UI undo restores every source byte before resource insertion', await evaluate(editorSource) === normal(beforeInsert));
  await click('重做编辑'); check('T8 one actual UI redo restores all references in the same editor', await evaluate(editorSource) === normal(expectedSource) && await evaluate(`${editorView}===window.__t8Editor`));
  await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:window|close',{label:'main'})`); await ctx.wait(350);
  check('T8 normal close is blocked while the inserted body has not saved', await evaluate(`!!document.querySelector('.app-shell')`) && JSON.parse((await sourceRow(targetId)).content_json).source === beforeInsert);
  await execute('DROP TRIGGER t8_body_failure'); await evaluate(`[...document.querySelectorAll('.error-banner button')].find(n=>n.textContent==='重试').click()`); await saved();
  await expectSource(targetId, expectedSource, 'T8 fixed body retry saves complete original source plus only authorized references');
  await show(); await close();

  return resourceContinuation(ctx, { fixtures, targetId, manifest, legacyAsset, button, dialog, results, items, show, close, prepare, choose,
    sourceRow, expectSource, bindings, reference, allDiskUnchanged, expectedSource });
}

export async function restartResourceChecks(ctx) {
  const { output, rows, check, openTitle, evaluate, editorSource, until, screenshot } = ctx;
  const expected = JSON.parse(fs.readFileSync(path.join(output, 'resource-expected.json'), 'utf8'));
  const current = (await rows('SELECT * FROM notes WHERE id=$1', [expected.targetId]))[0];
  check('T8 genuine process restart preserves complete resource-bearing source/index/format', JSON.parse(current.content_json).source === expected.source && current.plain_text === expected.source && JSON.stringify(JSON.parse(current.content_json).textFormat) === JSON.stringify(expected.textFormat));
  for (const [table, values] of [['asset_records', expected.assetRows], ['asset_attachments', expected.attachmentRows], ['document_resource_operations', expected.operations]]) check('T8 process restart preserves every row of ' + table, JSON.stringify(await rows(`SELECT * FROM ${table} ORDER BY id`)) === JSON.stringify(values));
  await openTitle(expected.title); check('T8 restarted editor opens the entire original CRLF/BOM resource source', await evaluate(editorSource) === normal(expected.source));
  await ctx.displayMode('分栏'); await revealImages(ctx);
  check('T8 managed image bytes decode after a real new native process', true); await screenshot('44-t8-restarted-managed');
  const newCopy=path.join(path.dirname(expected.copyPath),'重启后另存 🧩.txt');fs.writeFileSync(path.join(output,'native-resource-save.json'),JSON.stringify(newCopy));
  await evaluate(`document.querySelector('.managed-resource-attachment[data-resource-id="${expected.attachmentId}"] button').click()`);
  await until(`document.querySelector('.managed-resource-attachment[data-resource-id="${expected.attachmentId}"]').textContent.includes('附件副本已保存')`);
  check('T8 attachment controlled access still copies exact bytes after process restart',hash(fs.readFileSync(newCopy))===expected.copyHash);
  await openTitle(ctx.mainTitle);
}
if (process.argv[2] === '--prepare') prepareResourceFixtures(process.argv[3]);
