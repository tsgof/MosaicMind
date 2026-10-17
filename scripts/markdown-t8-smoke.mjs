import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const normal = source => source.replaceAll('\r\n', '\n');
async function revealImages({evaluate,until}) {
  await until(`document.querySelectorAll('.managed-resource-image').length===5`);
  const ids=await evaluate(`[...document.querySelectorAll('.managed-resource-image')].map(n=>n.dataset.resourceId)`);
  for(const id of ids){
    const selector=`.managed-resource-image[data-resource-id="${id}"]`;
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);
    await until(`document.querySelector(${JSON.stringify(selector)})?.querySelector('img')?.naturalWidth>0`);
  }
}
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
  const { output, evaluate, call, check, click, key, until, rows, execute, saved, editorView, editorSource, openTitle, screenshot, nativeSize, organization, title } = ctx;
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

  // Clipboard and DOM drop are explicit event simulations using bytes from real disk fixtures.
  const eventFile = async (type, file, name = path.basename(file), mime = 'image/png') => {
    const base64 = fs.readFileSync(file).toString('base64');
    await evaluate(`(() => {const data=new DataTransfer();const raw=atob(${JSON.stringify(base64)});data.items.add(new File([Uint8Array.from(raw,c=>c.charCodeAt(0))],${JSON.stringify(name)},{type:${JSON.stringify(mime)}}));const event=${type === 'paste' ? "new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true})" : "new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true})"};document.querySelector('.cm-content').dispatchEvent(event);})()`);
    await dialog();
  };
  await evaluate(`${editorView}.dispatch({selection:{anchor:${editorView}.state.doc.length}})`);
  await eventFile('paste', fixtures.files[0].filename, '剪贴板 🧩.png');
  const pasteId = (await items())[0].id;
  await execute('ALTER TABLE document_resource_operations RENAME TO t8_resource_offline');
  await prepare(); check('T8 unavailable database produces an unknown result, never a successful source reference', (await items())[0].status === '未确认' && await evaluate(editorSource) === normal(expectedSource));
  await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:window|close',{label:'main'})`); await ctx.wait(250);
  check('T8 unknown resource result blocks normal window destruction', await evaluate(`!!document.querySelector('.app-shell') && document.querySelector('.error-banner').textContent.includes('资源任务结果未确认')`));
  await execute('ALTER TABLE t8_resource_offline RENAME TO document_resource_operations');
  await button('重试失败 / 核实未确认资源'); await results(); check('T8 unknown retry uses the same logical ID and resolves exactly once', (await items())[0].id === pasteId && (await items())[0].status === '就绪');
  let link = (await bindings(targetId)).find(item => item.id === pasteId); expectedSource += reference(link); await button('插入就绪项到当前光标'); await saved();
  await expectSource(targetId, expectedSource, 'T8 simulated clipboard image inserts and saves exact source without replacing other text');
  check('T8 duplicate bytes reuse a material via source mapping while logical IDs remain different', link.asset_id !== pasteId && link.storage_id === pasteId && link.source !== `mosaicmind-asset://${pasteId}`);
  await show(); await close();
  await evaluate(`${editorView}.dispatch({selection:{anchor:${editorView}.state.doc.length}})`);
  const attachment = fixtures.files.find(file => file.relative.startsWith('普通附件'));
  await eventFile('drop', attachment.filename, '拖入附件 🧩 &.txt', 'text/plain');
  const dropId = (await items())[0].id;
  // A real occupied staging path tests storage failure, then the same UI item is retried.
  const appId = await evaluate('window.__TAURI_INTERNALS__.invoke("plugin:app|identifier")');
  if (!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t[89]\./.test(appId)) throw new Error('T8 storage fault isolation check failed');
  const assetsRoot = path.join(process.env.APPDATA, appId, 'assets'); const occupied = path.join(assetsRoot, dropId + '.part'); fs.mkdirSync(occupied);
  await prepare(); check('T8 a real occupied managed staging path fails without any body insertion', (await items())[0].status === '失败' && await evaluate(editorSource) === normal(expectedSource));
  if (path.dirname(occupied) !== assetsRoot || !fs.statSync(occupied).isDirectory()) throw new Error('Unexpected staging fault path'); fs.rmdirSync(occupied);
  await button('重试失败 / 核实未确认资源'); await results(); check('T8 real storage failure retries the same item successfully', (await items())[0].id === dropId && (await items())[0].status === '就绪');
  link = (await bindings(targetId)).find(item => item.id === dropId); expectedSource += reference(link); await button('插入就绪项到当前光标'); await saved(); await expectSource(targetId, expectedSource, 'T8 simulated file drop uses managed bytes and keeps the complete source/format');
  await show(); await close();

  // Cancellation waits for any in-flight file, keeps verified successes, and cleans unpublished files.
  const cancelFiles = Array.from({ length: 12 }, (_, i) => { const filename = path.join(fixtures.root, `资源取消-${i}.txt`); fs.writeFileSync(filename, '取消资源 ' + i); return { filename, hash: hash(fs.readFileSync(filename)) }; });
  fs.writeFileSync(manifest, JSON.stringify(cancelFiles.map(item => item.filename))); await choose();
  await evaluate(`[...document.querySelectorAll('.resource-dialog button')].find(n=>n.textContent==='确认准备资源').click(); queueMicrotask(()=>[...document.querySelectorAll('.resource-dialog button')].find(n=>n.textContent==='停止后续资源')?.click())`);
  await results(); const cancellation = await items(); check('T8 cancel distinguishes completed and cancelled items without modifying the draft', cancellation.some(item => item.status === '已取消') && cancellation.every(item => ['已取消', '就绪'].includes(item.status)) && await evaluate(editorSource) === normal(expectedSource));
  await close();
  check('T8 unpublished cancellation files are cleaned while committed resources remain', cancellation.filter(item => item.status === '已取消').every(item => !fs.existsSync(path.join(assetsRoot, item.id + '.part')) && !fs.existsSync(path.join(assetsRoot, item.id + '.bin'))) && fs.readdirSync(assetsRoot).every(name => !name.endsWith('.part')));

  // Native policy probes, deliberately separate from UI imports: forged byte counts cannot
  // bypass the reservation or publish a truncated file, and own unpublished staging is removed.
  const probeId=crypto.randomUUID();
  await evaluate(`window.__TAURI_INTERNALS__.invoke('begin_document_resource',{id:${JSON.stringify(probeId)},size:1})`);
  let bounded=false;try{await evaluate(`window.__TAURI_INTERNALS__.invoke('append_asset_chunk',{id:${JSON.stringify(probeId)},chunk:[1,2]})`);}catch{bounded=true;}
  check('T8 native chunk writes cannot exceed declared resource reservation',bounded&&fs.statSync(path.join(assetsRoot,probeId+'.part')).size===0);
  bounded=false;try{await evaluate(`window.__TAURI_INTERNALS__.invoke('finalize_document_resource',{id:${JSON.stringify(probeId)},name:'truncated.txt'})`);}catch{bounded=true;}
  check('T8 native finalization cannot publish an incomplete reserved file',bounded&&!fs.existsSync(path.join(assetsRoot,probeId+'.bin')));
  await evaluate(`window.__TAURI_INTERNALS__.invoke('discard_document_resource',{id:${JSON.stringify(probeId)}})`);
  await evaluate(`window.__TAURI_INTERNALS__.invoke('release_document_resources',{ids:[${JSON.stringify(probeId)}],tokens:[]})`);

  // Preview, association checks, missing resources and object URL disposal through the real UI.
  await ctx.displayMode('分栏'); await until(`document.querySelectorAll('.managed-resource-image img').length===5 && [...document.querySelectorAll('.managed-resource-image img')].every(n=>n.naturalWidth>0)`);
  check('T8 actual Release decodes managed PNG/JPEG via Blob URLs with no remote/file sources', await evaluate(`[...document.querySelectorAll('.managed-resource-image img')].every(n=>n.src.startsWith('blob:')) && !window.__t8Pwned && document.querySelectorAll('.managed-resource-attachment button').length===4`));
  const attachmentLink=(await bindings(targetId)).find(item=>item.name==='普通附件 🧩 & [a].txt');
  const copyPath=path.join(fixtures.root,'另存副本 🧩.txt'); const saveManifest=path.join(output,'native-resource-save.json');
  const access=()=>evaluate(`document.querySelector('.managed-resource-attachment[data-resource-id="${attachmentLink.id}"] button').click()`);
  const accessStatus=message=>until(`document.querySelector('.managed-resource-attachment[data-resource-id="${attachmentLink.id}"]').textContent.includes(${JSON.stringify(message)})`);
  fs.writeFileSync(saveManifest,JSON.stringify(copyPath)); await access(); await accessStatus('附件副本已保存');
  check('T8 explicit attachment action copies complete original bytes through native controlled access',fs.readFileSync(copyPath).equals(fs.readFileSync(attachment.filename)));
  await access(); await accessStatus('文件已存在'); check('T8 attachment access never overwrites an existing destination',fs.readFileSync(copyPath).equals(fs.readFileSync(attachment.filename)));
  fs.writeFileSync(saveManifest,'null'); await access(); await accessStatus('已取消另存');
  check('T8 cancelling attachment access keeps original and managed bytes intact',allDiskUnchanged());
  const image = (await bindings(targetId)).find(item => item.kind === 'image');
  let denied = false; try { await evaluate(`window.__TAURI_INTERNALS__.invoke('read_document_resource',{noteId:${JSON.stringify(organization.mainId)},id:${JSON.stringify(image.id)}})`); } catch { denied = true; }
  check('T8 native reader refuses a logical ID associated only with another document', denied);
  denied = false; try { await evaluate(`window.__TAURI_INTERNALS__.invoke('read_document_resource',{noteId:${JSON.stringify(targetId)},id:'../../secret'})`); } catch { denied = true; }
  check('T8 traversal references cannot cross the native ID boundary', denied);
  denied = false; try { await evaluate(`window.__TAURI_INTERNALS__.invoke('read_stored_asset',{id:${JSON.stringify(image.storage_id)}})`); } catch { denied = true; }
  check('T8 legacy storage reader cannot bypass document association checks', denied);
  const managedPath = path.join(assetsRoot, image.source.replace('mosaicmind-asset://', '') + '.bin'), held = managedPath + '.t8-held';
  fs.renameSync(managedPath, held);
  try {
  await openTitle(title); await until('window.__t8Urls.live.size===0'); await openTitle('资源测试文档'); await ctx.displayMode('分栏');
  await until(`document.querySelector('.managed-resource-image')?.textContent.includes('不可用')`);
  check('T8 missing file shows a logical-ID diagnostic and preserves the entire source', await evaluate(`document.querySelector('.managed-resource-image').textContent.includes(${JSON.stringify(image.id)})`) && await evaluate(editorSource) === normal(expectedSource));
  } finally { if (fs.existsSync(held) && !fs.existsSync(managedPath)) fs.renameSync(held, managedPath); }
  await evaluate(`document.querySelector('.managed-resource-image button').click()`); await until(`document.querySelectorAll('.managed-resource-image img').length===5 && [...document.querySelectorAll('.managed-resource-image img')].every(n=>n.naturalWidth>0)`);
  check('T8 missing-file retry reads the restored managed copy without rewriting source', await evaluate(editorSource) === normal(expectedSource));
  await screenshot('41-t8-managed-preview');

  // Real UI organization/search/find after resource insertion, with no body side effects.
  await evaluate(`(() => {const n=document.querySelector('select[aria-label="当前文档文件夹"]');n.value=${JSON.stringify(organization.folderId)};n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await until(`document.querySelector('select[aria-label="当前文档文件夹"]').value===${JSON.stringify(organization.folderId)} && !document.querySelector('select[aria-label="当前文档文件夹"]').disabled`);
  await evaluate(`document.querySelector('.current-organization button').click()`); await until(`document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true' && !document.querySelector('.current-organization button').disabled`);
  await ctx.input('.search-field input', 'mosaicmind-resource:'); await until(`document.querySelector('.note-list')?.getAttribute('aria-busy')==='false' && [...document.querySelectorAll('.note-list-item')].some(n=>n.getAttribute('aria-label')==='资源测试文档')`);
  check('T8 saved source remains searchable and independently organized', (await rows('SELECT folder_id,favorite FROM note_organization WHERE note_id=$1', [targetId]))[0].folder_id === organization.folderId && await evaluate(editorSource) === normal(expectedSource));
  await ctx.displayMode('源码'); await evaluate(`${editorView}.focus()`); await key('f', 'KeyF', 2); await until(`!!document.querySelector('.markdown-find')`); await button('关闭查找');
  const size = nativeSize(760, 560); await click('插入当前文档资源'); await dialog(); await screenshot('42-t8-dark-760x560');
  check('T8 minimum-window resource confirmation stays within the client area', size.dpi === 96 && await evaluate(`(()=>{const r=document.querySelector('.resource-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth})()`));
  await button('返回编辑'); await click('切换浅色主题'); await show(); await screenshot('43-t8-light-760x560');
  await key('Tab', 'Tab'); check('T8 resource dialog supports visible keyboard focus', await evaluate(`document.activeElement.closest('.resource-dialog') && getComputedStyle(document.activeElement).outlineStyle!=='none'`));
  await button('取消本批'); await until(`!document.querySelector('.resource-dialog')`); await click('切换深色主题'); nativeSize(1600, 900);
  fs.writeFileSync(path.join(output, 'resource-fixtures.json'), JSON.stringify({ ...fixtures, cancelFiles }, null, 2));
  const finalBindings = await bindings(targetId), current = await sourceRow(targetId);
  check('T8 all original source files are still exact after all UI operations', allDiskUnchanged() && cancelFiles.every(item => hash(fs.readFileSync(item.filename)) === item.hash));
  const assetRows = await rows('SELECT * FROM asset_records ORDER BY id'), attachmentRows = await rows('SELECT * FROM asset_attachments ORDER BY id'), operations = await rows('SELECT * FROM document_resource_operations ORDER BY id'),inboxRows=await rows('SELECT * FROM inbox_items ORDER BY id');
  const managed = fs.readdirSync(assetsRoot).filter(name => name.endsWith('.bin')).map(name => ({ name, hash: hash(fs.readFileSync(path.join(assetsRoot, name))) }));
  const versions = await rows('SELECT * FROM note_versions WHERE note_id=$1 ORDER BY revision', [targetId]);
  const bodyReceipts = await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.id')=$1 ORDER BY operation_id", [targetId]);
  // Leave one known, completed-but-uncommitted file to the actual OS normal-close guard.
  const cleanupFile=path.join(fixtures.root,'正常关闭清理.txt');fs.writeFileSync(cleanupFile,'本批未提交文件应在正常关闭时安全清理');
  fixtures.files.push({relative:'正常关闭清理.txt',filename:cleanupFile,hash:hash(fs.readFileSync(cleanupFile))});
  fs.writeFileSync(manifest,JSON.stringify([cleanupFile]));
  await execute("CREATE TRIGGER t8_close_cleanup_failure BEFORE INSERT ON asset_attachments WHEN (SELECT original_file_name FROM asset_records WHERE id=NEW.asset_id)='正常关闭清理.txt' BEGIN SELECT RAISE(ABORT,'t8_close_cleanup_failure'); END");
  await choose();await prepare();const uncommitted=(await items())[0];await execute('DROP TRIGGER t8_close_cleanup_failure');
  check('T8 known failed association retains its completed file until explicit dismiss or normal close',uncommitted.status==='失败'&&fs.existsSync(path.join(assetsRoot,uncommitted.id+'.bin'))&&!(await bindings(targetId)).some(item=>item.id===uncommitted.id));
  await button('返回编辑');
  fs.writeFileSync(path.join(output,'resource-fixtures.json'),JSON.stringify({...fixtures,cancelFiles},null,2));
  const result = { targetId, title: '资源测试文档', source: expectedSource, initialSource: fixtures.source, textFormat: fixtures.textFormat, projectId: current.project_id, folderId: organization.folderId, favorite: true, finalBindings, assetRows, attachmentRows, operations, managed, cancellation, versions, bodyReceipts, uncommitted,inboxRows,legacyAsset,
    copyPath, copyHash: hash(fs.readFileSync(copyPath)), attachmentId: attachmentLink.id,
    driverBoundary: { picker: 'Actual UI and actual native path authorization/read; OS picker result supplied by a manifest gated to this isolated T8 app ID.', legacyMaterial:'Original file-input change handler, DataTransfer/File simulation using actual disk bytes; native legacy byte-reader authorization probed directly, AI/provider not invoked.', attachmentSave: 'Actual UI and actual native copy; Save dialog result injected by manifest gated to isolated T8 ID. Real OS dialog mouse/keyboard unverified.', clipboard: 'ClipboardEvent/DataTransfer/File simulation using bytes from actual disk; real OS clipboard unverified.', drop: 'DragEvent/DataTransfer/File simulation using actual disk bytes; native OS drop hook implemented and Rust path checks run, real mouse drag unverified.', IME: 'CDP input and simulated composition are not real IME.' } };
  await openTitle(title); await until('window.__t8Urls.live.size===0'); check('T8 document switch releases every previously created object URL', await evaluate(`window.__t8Urls.created>0 && window.__t8Urls.created===window.__t8Urls.revoked`));
  await saved(); return result;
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
