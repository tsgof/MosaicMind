// Synthetic production SQLite/UI acceptance. Called only after the runner verifies
// PID, appId, executable and storage paths. CDP input is not real IME/DPI evidence.
import fs from 'node:fs';
import path from 'node:path';
import { fileCommand } from './workbench-menu.mjs';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';

export async function workbenchProbe(c) {
  const { out, call, evaluate, until, invoke, sql, open, key, saved, save, editor } = c;
  const checks = [], record = name => checks.push(name);
  const press = async (label, scope = '') => {
    const selector = JSON.stringify(scope ? scope + ' button' : 'button');
    const find = `[...document.querySelectorAll(${selector})].find(n=>n.textContent.trim()===${JSON.stringify(label)}&&!n.disabled)`;
    await until(`!!(${find})`); await evaluate(`(${find}).click()`);
  };
  const input = async (selector, text) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).select()`); await call('Input.insertText', { text }); };
  const screenshot = async name => { fs.writeFileSync(path.join(out, 'workbench-' + name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  const noDialog = () => until(`!document.querySelector('dialog[open]')`);
  const command = (label, group) => fileCommand(evaluate, until, label, group);
  const editEnd = async text => { await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});(${editor}.dom.querySelector('.markdown-native-input')??${editor}.contentDOM).focus()`); await call('Input.insertText', { text }); };

  await open('T13-small');
  await key('n', 'KeyN', 78, 2);
  await until(`document.querySelector('.title-input')?.value===''`);
  await command('重命名…'); await input('[aria-label="新文档名称"]', '工作台验收 · 合成文档'); await press('保存名称'); await noDialog();
  await editEnd('# 工作台验收\n\n这是一份隔离测试文档，保存于本机。\n\n## 文件工作流\n\n- 打开已有文档\n- 保护未保存的草稿\n- 创建固定快照副本\n\n> 编辑工作区副本不会修改磁盘原文件。\n'); await saved();
  let source = (await sql("SELECT * FROM notes WHERE title='工作台验收 · 合成文档'"))[0];
  record('Ctrl+N creates one Markdown document and rename saves');
  await command('新建文件夹…'); await input('[aria-label="文件夹名称"]', '验收资料'); await press('保存文件夹'); await noDialog();
  await command('移动到文件夹…');
  await evaluate(`(()=>{const s=document.querySelector('[aria-label="当前文档文件夹"]');s.value=[...s.options].find(n=>n.textContent==='验收资料').value;s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await until(`document.querySelector('dialog[open]')?.textContent.includes('正在保存整理信息')===false`); await press('完成'); await noDialog();
  if (!(await sql('SELECT f.name FROM note_organization o JOIN folders f ON f.id=o.folder_id WHERE o.note_id=?', [source.id])).some(n => n.name === '验收资料')) throw Error('Move did not persist');
  record('folder create and same-project move preserve document ID');

  // Lose only this synthetic copy's successful commit response, preserving its
  // actual SQLite receipt and intent. No timers or fake progress are installed.
  // Tauri 2.12 defines invoke as non-writable. Intercept the transport's fetch
  // reply instead: await the real transaction, then return an error reply once.
  // A real SQL receipt must exist before retry; no product code is replaced.
  save('copy-fault-boundary', await evaluate(`(()=>{const d=Object.getOwnPropertyDescriptor(window.__TAURI_INTERNALS__,'invoke');return {invokeWritable:d.writable,invokeConfigurable:d.configurable,transport:'fetch successful SQL response replaced once after real commit'}})()`));
  await evaluate(`(()=>{const original=window.fetch;window.__copyFaultOriginal=original;window.__copyLost=false;window.fetch=async function(url,options,...rest){const response=await original.call(this,url,options,...rest);let args;try{args=JSON.parse(options?.body)}catch{}if(!window.__copyLost&&String(url).includes('plugin%3Asql%7Cexecute')&&args?.query?.startsWith('INSERT INTO note_commit_envelopes')&&args.values?.some(v=>typeof v==='string'&&v.includes('"kind":"workspace_copy"'))&&response.headers.get('Tauri-Response')==='ok'){window.__copyLost=true;return new Response(JSON.stringify('synthetic lost copy receipt'),{headers:{'content-type':'application/json','Tauri-Response':'error'}})}return response};if(window.fetch===original)throw Error('fetch interception unavailable')})()`);
  await command('创建工作区副本…');
  const fixed = await evaluate(`${editor}.state.doc.toString()`);
  await press('确认创建副本'); await until(`document.querySelector('dialog[open]')?.textContent.includes('副本结果尚未确认')`);
  if (!await evaluate('window.__copyLost')) throw Error('Copy transport fault was not exercised');
  await screenshot('copy-unknown'); await press('返回编辑'); await noDialog(); await editEnd('\n后续输入继续保留。');
  await command('查看并核实副本任务…'); await press('核实并重试原副本');
  await until(`document.querySelector('dialog[open]')?.textContent.includes('副本已保存在本机')`);
  await evaluate(`window.fetch=window.__copyFaultOriginal;delete window.__copyFaultOriginal;delete window.__copyLost`);
  const copies = await sql('SELECT n.* FROM document_copies c JOIN notes n ON n.id=c.note_id WHERE c.origin_id=?', [source.id]);
  if (copies.length !== 1 || JSON.parse(copies[0].content_json).source !== fixed) throw Error('Copy snapshot/retry mismatch');
  if (!(await evaluate(`${editor}.state.doc.toString()`)).includes('后续输入继续保留')) throw Error('Later source draft lost');
  if ((await sql('SELECT * FROM document_copy_intents')).length) throw Error('Copy intent not resolved');
  await press('返回编辑'); await noDialog(); await saved(); record('native lost-copy receipt retries exact ID/body and preserves newer source draft');

  await command('文档信息…'); await screenshot('information'); await press('关闭', 'dialog[open]'); await noDialog();
  const node = await evaluate(`(()=>{window.__workbenchView=${editor};return true})()`); if (!node) throw Error('Editor unavailable');
  await key('o', 'KeyO', 79, 2); await until(`!!document.querySelector('.picker-results button')`); await screenshot('picker');
  await press('取消', 'dialog[open]'); await noDialog();
  if (!await evaluate(`${editor}===window.__workbenchView`)) throw Error('Picker cancellation remounted editor');
  await evaluate('delete window.__workbenchView'); record('Ctrl+O opens existing workspace picker; cancel retains editor instance');

  for (const [width, height] of [[1536, 1024], [1280, 800], [760, 560]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    for (const theme of ['dark', 'light']) {
      const current = await evaluate(`document.documentElement.dataset.theme??'dark'`);
      if (current !== theme) await evaluate(`document.querySelector('[aria-label="切换${theme === 'dark' ? '深' : '浅'}色主题"]').click()`);
      await screenshot(`${width}x${height}-${theme}`);
      const bounds = await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,top:document.querySelector('.topbar').getBoundingClientRect().toJSON(),file:document.querySelector('[data-file-trigger]').getBoundingClientRect().toJSON()})`);
      if (bounds.scroll > width || bounds.file.left < 0 || bounds.file.right > width) throw Error('Workbench horizontal overflow: ' + JSON.stringify(bounds));
    }
    await command('打开文档…'); await screenshot(`${width}x${height}-dialog`); await press('取消', 'dialog[open]');
    await evaluate(`document.querySelector('[data-file-trigger]').click()`); await screenshot(`${width}x${height}-menu`); await key('Escape', 'Escape', 27);
    await evaluate(`document.querySelector('[aria-label="文档操作菜单"]').click()`);
    const menuFits = await evaluate(`(()=>{const r=document.querySelector('.command-menu').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()`);
    if (!menuFits) throw Error('Title menu exceeds viewport');
    await screenshot(`${width}x${height}-title-menu`); await key('Escape', 'Escape', 27);
  }
  record('dark/light layouts at three CSS viewport sizes have no document overflow');
  await call('Emulation.clearDeviceMetricsOverride');
  if (await evaluate(`document.documentElement.dataset.theme==='light'`)) await evaluate(`document.querySelector('[aria-label="切换深色主题"]').click()`);
  // Restore sidebars after narrow-window auto-folding for the sustained driver.
  if (await evaluate(`document.querySelector('[aria-label="显示导航"]')!==null`)) await evaluate(`document.querySelector('[aria-label="显示导航"]').click()`);
  if (await evaluate(`document.querySelector('[aria-label="显示检视器"]')!==null`)) await evaluate(`document.querySelector('[aria-label="显示检视器"]').click()`);

  // Exercise native authorization of copied resource URIs, including the actual
  // managed bytes. Selection paths are synthetic fixtures, not OS dialog proof.
  prepareResourceFixtures(out);
  const fixtures = JSON.parse(fs.readFileSync(path.join(out, 'resource-fixtures.json'), 'utf8'));
  const files = fixtures.files.filter(f => f.relative === '中文 🧩 [图] &()#.png' || f.relative === '普通附件 🧩 & [a].txt');
  fs.writeFileSync(path.join(out, 'resource-pick.json'), JSON.stringify(files.map(f => f.filename)));
  await evaluate(`document.querySelector('[aria-label="插入当前文档资源"]').click()`); await press('确认准备资源', '.resource-dialog');
  await until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===2`);
  await press('插入就绪项到当前光标', '.resource-dialog'); await noDialog();
  await evaluate(`document.querySelector('[aria-label="查看资源任务"]').click()`); await press('关闭资源结果', '.resource-dialog'); await noDialog(); await saved();
  await command('创建工作区副本…'); await input('[aria-label="副本名称"]', '工作台验收 · 资源副本'); await press('确认创建副本');
  await until(`document.querySelector('dialog[open]')?.textContent.includes('副本已保存在本机')`);
  const resourceCopy = (await sql("SELECT * FROM notes WHERE title='工作台验收 · 资源副本'"))[0];
  const bindings = await sql('SELECT * FROM document_resource_bindings WHERE note_id=?', [resourceCopy.id]);
  if (bindings.length !== 2 || !(await sql('SELECT * FROM asset_attachments WHERE note_id=?', [resourceCopy.id])).length) throw Error('Copied resource bindings missing');
  for (const binding of bindings) await invoke('verify_document_resource', { noteId: resourceCopy.id, id: binding.id });
  const imageBinding = bindings.find(b => b.kind === 'image'), imageBytes = await invoke('read_document_resource', { noteId: resourceCopy.id, id: imageBinding.id });
  if (!Buffer.from(imageBytes.bytes).equals(fs.readFileSync(files.find(f => f.relative.endsWith('.png')).filename))) throw Error('Copied image bytes differ');
  const unrelated = (await sql("SELECT id FROM notes WHERE title='T13-legacy'"))[0].id;
  let denied = false; try { await invoke('verify_document_resource', { noteId: unrelated, id: imageBinding.id }); } catch { denied = true; }
  if (!denied) throw Error('Unrelated document gained resource authorization');
  await press('返回编辑'); await noDialog(); record('copied image/attachment bindings verify through native storage; exact bytes retained and unrelated document denied');

  await open('T13-legacy');
  const legacy = (await sql("SELECT * FROM notes WHERE title='T13-legacy'"))[0];
  await evaluate(`void(window.__legacyNode=document.querySelector('.prose-editor'))`);
  await command('新建 Markdown 副本…'); await screenshot('legacy-confirm');
  if (!await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(n=>n.textContent==='确认创建副本').disabled`)) throw Error('Loss confirmation missing');
  await evaluate(`document.querySelector('dialog[open] input[type="checkbox"]').click()`); await press('确认创建副本');
  await until(`document.querySelector('dialog[open]')?.textContent.includes('副本已保存在本机')`);
  const converted = (await sql('SELECT n.* FROM document_copies c JOIN notes n ON n.id=c.note_id WHERE c.origin_id=? AND c.conversion=1', [legacy.id]))[0];
  if (!converted || JSON.parse(converted.content_json).format !== 'markdown') throw Error('Conversion did not create Markdown');
  if ((await sql('SELECT content_json FROM notes WHERE id=?', [legacy.id]))[0].content_json !== legacy.content_json || !await evaluate(`document.querySelector('.prose-editor')===window.__legacyNode`)) throw Error('Legacy source/session was replaced');
  await evaluate('delete window.__legacyNode'); await screenshot('legacy-complete'); await press('返回编辑'); await noDialog();
  record('G01 explicit loss confirmation creates real Markdown copy and preserves original TipTap/session');

  // Recent clearing and close are distinct from recycling.
  await open('工作台验收 · 合成文档');
  const count = (await sql('SELECT count(*) AS total FROM notes'))[0].total;
  await command('清空当前范围最近记录', '最近打开');
  if ((await sql('SELECT count(*) AS total FROM notes'))[0].total !== count) throw Error('Clearing recent deleted notes');
  await key('w', 'KeyW', 87, 2); await until(`!document.querySelector('.title-input')`);
  if ((await sql('SELECT deleted_at FROM notes WHERE id=?', [source.id]))[0].deleted_at !== null) throw Error('Close deleted document');
  await key('o', 'KeyO', 79, 2); await until(`!!document.querySelector('.picker-results button')`);
  await evaluate(`[...document.querySelectorAll('.picker-results button')].find(n=>n.textContent.includes('工作台验收 · 合成文档')).click()`); await noDialog();
  record('clear recent and Ctrl+W preserve stored document; picker reopens by ID');
  await open('T13-small');
  save('workbench-results', { passed: true, checks, sourceId: source.id, copyId: copies[0].id, resourceCopyId: resourceCopy.id, conversionId: converted.id, boundaries: 'Synthetic production SQLite; CDP commands and CSS viewport emulation. Real IME, OS dialogs, drag/drop, physical DPI and screen reader remain manual.' });
}
