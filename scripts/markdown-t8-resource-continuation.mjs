import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export const normal = source => source.replaceAll('\r\n', '\n');
export async function revealImages({evaluate,until}) {
  await until(`document.querySelectorAll('.managed-resource-image').length===5`);
  const ids=await evaluate(`[...document.querySelectorAll('.managed-resource-image')].map(n=>n.dataset.resourceId)`);
  for(const id of ids){
    const selector=`.managed-resource-image[data-resource-id="${id}"]`;
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);
    await until(`document.querySelector(${JSON.stringify(selector)})?.querySelector('img')?.naturalWidth>0`);
  }
}

export async function resourceContinuation(ctx, state) {
  const { output, evaluate, check, click, key, until, rows, execute, saved, editorView, editorSource, openTitle, screenshot, nativeSize, organization, title } = ctx;
  const { fixtures, targetId, manifest, legacyAsset, button, dialog, results, items, show, close, prepare, choose, sourceRow, expectSource, bindings, reference, allDiskUnchanged } = state;
  let { expectedSource } = state;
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
  await ctx.displayMode('源码'); await evaluate(`${editorView}.focus()`); await key('f', 'KeyF', 2); await until(`!!document.querySelector('.markdown-find')`); await key('Escape', 'Escape');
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
