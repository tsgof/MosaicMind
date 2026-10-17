import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const normalize = source => source.replaceAll('\r\n', '\n');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export async function exportChecks(ctx) {
  const { evaluate, call, check, click, key, until, wait, screenshot, rows, execute, saved, editorSource, editorView, openTitle, output, title, nativeSize } = ctx;
  const appId = await evaluate('window.__TAURI_INTERNALS__.invoke("plugin:app|identifier")');
  if (!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t9\./.test(appId)) throw new Error('T9 requires verified isolated identity');
  const root = path.resolve(output, 'standalone-exports'); fs.mkdirSync(root);
  const fixture = path.join(output, 'native-export-save.json');
  const outputTo = value => fs.writeFileSync(fixture, JSON.stringify(value));
  const button = async text => { await evaluate(`(()=>{const b=[...document.querySelectorAll('.export-dialog button')].find(n=>n.textContent===${JSON.stringify(text)});if(!b||b.disabled)throw Error('Export button unavailable: '+${JSON.stringify(text)});b.click();})()`); };
  const phase = state => until(`document.querySelector('[data-export-phase]')?.dataset.exportPhase===${JSON.stringify(state)} && document.querySelector('[data-export-phase]')?.dataset.exportBusy==='false'`);
  const show = async () => { await evaluate(`document.querySelector('.export-control').click()`); await until(`!!document.querySelector('.export-dialog[open]')`); };
  const dismiss = async () => { await button('关闭导出结果'); await until(`!document.querySelector('.export-dialog')`); };
  const begin = async (mode, destination) => { outputTo(destination); await show(); await button(mode); await phase('ready'); return await evaluate(`document.querySelector('[data-export-id]').dataset.exportId`); };
  const publish = async (partial = false) => { await button(partial ? '确认部分导出（附问题清单）' : '确认发布导出'); await phase(partial ? 'partial' : 'published'); };
  const captures = [];
  const captureOutput = target => {
    const isDir = fs.statSync(target).isDirectory(); const files = isDir ? fs.readdirSync(target).map(n => [n, fs.readFileSync(path.join(target, n))]) : [[path.basename(target), fs.readFileSync(target)]];
    const result = { target, directory: isDir, files: files.map(([name, bytes]) => ({ name, hex: bytes.toString('hex'), sha256: hash(bytes), size: bytes.length })) }; captures.push(result); return result;
  };
  const resourceExpected = readJson(path.join(output, 'resource-expected.json'));
  const assetsRoot = path.join(process.env.APPDATA, appId, 'assets');
  const managedBefore = fs.readdirSync(assetsRoot).map(name => ({ name, hex: fs.readFileSync(path.join(assetsRoot, name)).toString('hex') }));
  const imports = readJson(path.join(output, 'import-expected.json'));
  const chooseProject = async id => { await evaluate(`(()=>{const s=document.querySelector('select[aria-label="当前项目"]');s.value=${JSON.stringify(id ?? '__unassigned')};s.dispatchEvent(new Event('change',{bubbles:true}));})()`); await wait(120); };
  await chooseProject(imports.target.projectId);
  // Genuine UI opens and raw exports of unchanged T7 documents, never a direct export-service call.
  for (const [i, item] of imports.imports.filter(i => i.source === i.originalSource && path.basename(i.filename) !== '同名.md').entries()) {
    const note = (await rows('SELECT title,content_json FROM notes WHERE id=$1', [item.id]))[0]; await openTitle(note.title);
    const target = path.join(root, `原文-${i}.md`); await begin('导出 Markdown', target); await publish();
    const bytes = fs.readFileSync(target);
    check('T9 raw UI export recovers complete unchanged T7 bytes: ' + path.basename(item.filename), bytes.equals(fs.readFileSync(item.filename)));
    captureOutput(target); await dismiss();
  }
  await chooseProject(resourceExpected.projectId); await openTitle(resourceExpected.title); await until(`!!document.querySelector('.cm-content')`);
  const base = resourceExpected.source;
  await execute(`CREATE TRIGGER t9_body_failure BEFORE UPDATE ON notes WHEN OLD.id='${resourceExpected.targetId}' BEGIN SELECT RAISE(ABORT,'t9_body_failure'); END`);
  // Create an explicitly visible unsaved draft via real editor input. Existing resource associations
  // are the ones produced by T8 UI, including deduplication onto legacy storage IDs.
  const bindings = resourceExpected.finalBindings;
  const unique = [...new Map(bindings.map(b => [b.id, b])).values()];
  const image = unique.find(r => r.kind === 'image') ?? unique[0];
  const resourceUri = id => 'mosaicmind-resource:' + id;
  const cleanSource = '\ufeff# H1 与标题独立 🧩 e\u0301  \r\n\r\n' + unique.map((b, i) => `${b.kind === 'image' ? '!' : ''}[资源 ${i}](${resourceUri(b.id)})`).join('\r\n') + `\r\n重复 ![共享][same] [共享][same]\r\n\r\n[same]: <${resourceUri(image.id)}> "保留标题"\r\n\r\n\`${resourceUri(image.id)}\`\r\n\r\n\`\`\`md\r\n![不得替换](${resourceUri(image.id)})\r\n\`\`\`\r\n<custom data-resource="${resourceUri(image.id)}">惰性 HTML</custom>\r\n$$ unknown $$  \r\n`;
  const setDraft = async source => { await evaluate(`${editorView}.dispatch({selection:{anchor:0,head:${editorView}.state.doc.length}});${editorView}.focus()`); await call('Input.insertText', { text: source }); await until(`document.querySelector('.statusbar').textContent.includes('保存失败')`); };
  await setDraft(cleanSource);
  // New inserted separators follow CM's CRLF insertion policy. Verify authoritative source through
  // the eventual export and SQL receipts, while CM exposes normalized logical lines.
  check('T9 draft preparation uses actual editor input with full visible text', await evaluate(editorSource) === normalize(cleanSource));
  await evaluate(`window.__t9Editor=${editorView};window.__t9Selection=${editorView}.state.selection.toJSON();window.__t9Scroll=${editorView}.scrollDOM.scrollTop`);
  const businessSnapshot = async () => {
    const tables = await rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const data = {};
    for (const { name } of tables) data[name] = await rows(`SELECT * FROM "${name.replaceAll('"', '""')}" ORDER BY rowid`);
    return data;
  };
  const beforeExport = await businessSnapshot();
  const bundle = path.join(root, '完整文档包 🧩'); const opId = await begin('导出文档及资源', bundle);
  check('T9 fixed snapshot identifies current failed-save draft and no output is published before confirmation', await evaluate(`document.querySelector('[data-export-snapshot]').textContent.includes('保存失败')`) && !fs.existsSync(bundle));
  await publish(); const complete = captureOutput(bundle); const report = readJson(path.join(bundle, 'issues.json'));
  check('T9 complete package contains accurate clean issue report', report.complete === true && report.issues.length === 0);
  const exported = fs.readFileSync(path.join(bundle, 'document.md')); const exportedText = exported.toString('utf8').slice(1); // encoding BOM only
  const names = report.files.filter(f => f.name !== 'document.md').map(f => f.name);
  check('T9 stable same-name conflicts and SHA deduplication use portable filenames', names.includes('同名.png') && names.includes('同名 (2).png') && names.every(n => !n.includes('mosaicmind-asset:') && !n.includes('\\') && !n.includes('/')) && names.length === new Set(unique.map(b => b.sha256)).size);
  check('T9 every packaged file has complete bytes/hash of actual mapped storage', report.files.filter(f => f.name !== 'document.md').every(f => { const bytes = fs.readFileSync(path.join(bundle, f.name)); return hash(bytes) === f.sha256 && bytes.length === f.size && resourceExpected.assetRows.some(a => a.source.startsWith('mosaicmind-asset://') && bytes.equals(fs.readFileSync(path.join(assetsRoot, a.source.slice('mosaicmind-asset://'.length) + '.bin')))); }));
  check('T9 code/inline/HTML URI text stays unchanged in exported copy', exportedText.includes(`\`${resourceUri(image.id)}\``) && exportedText.includes(`![不得替换](${resourceUri(image.id)})`) && exportedText.includes(`data-resource="${resourceUri(image.id)}"`));
  check('T9 package published as one new directory with no remaining own staging', !fs.existsSync(path.join(root, '.mosaicmind-export-' + opId)));
  check('T9 export preserves current instance, selection, scroll and complete visible draft', await evaluate(`${editorView}===window.__t9Editor && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t9Selection) && ${editorView}.scrollDOM.scrollTop===window.__t9Scroll`) && await evaluate(editorSource) === normalize(cleanSource));
  check('T9 export changes no business table, body request, resource receipt, organization or settings', JSON.stringify(await businessSnapshot()) === JSON.stringify(beforeExport));
  await screenshot('50-t9-complete-package'); await dismiss();
  // A target created AFTER authorization must survive a publication refusal and stable-ID retry.
  const collision = path.join(root, '发布冲突.md'); const collisionId = await begin('导出 Markdown', collision); fs.writeFileSync(collision, 'existing user file');
  await button('确认发布导出'); await until(`document.querySelector('.export-dialog [role=alert]')?.textContent.includes('名称冲突')`);
  check('T9 no-overwrite refusal preserves every existing user byte and original operation ID', fs.readFileSync(collision, 'utf8') === 'existing user file' && await evaluate(`document.querySelector('[data-export-id]').dataset.exportId`) === collisionId);
  fs.unlinkSync(collision); await button('核实并重试原导出'); await phase('published');
  check('T9 publish retry uses identical raw snapshot bytes and leaves managed URIs intact', fs.readFileSync(collision).equals(Buffer.from('\ufeff' + cleanSource)));
  captureOutput(collision); await dismiss();
  // Missing managed file: confirmed partial output + retry of the same immutable snapshot.
  const victim = unique[0]; const record = resourceExpected.assetRows.find(a => a.id === victim.asset_id); const original = path.join(assetsRoot, record.source.slice('mosaicmind-asset://'.length) + '.bin'); const held = original + '.t9-held';
  fs.renameSync(original, held);
  let missingId;
  try {
    const partial = path.join(root, '缺失资源部分包'); missingId = await begin('导出文档及资源', partial);
    check('T9 missing resource blocks full-success confirmation and is listed explicitly', await evaluate(`!![...document.querySelectorAll('.export-dialog button')].find(n=>n.textContent==='确认部分导出（附问题清单）') && document.querySelector('.export-dialog').textContent.includes('缺失')`) && !fs.existsSync(partial));
    await publish(true); const partialReport = readJson(path.join(partial, 'issues.json'));
    check('T9 explicitly confirmed partial output retains missing managed URI and accurate issue list', !partialReport.complete && partialReport.issues.some(i => i.resource === victim.id) && fs.readFileSync(path.join(partial, 'document.md'), 'utf8').includes(resourceUri(victim.id)));
    captureOutput(partial); await screenshot('51-t9-partial-package'); await dismiss();
    const retryTarget = path.join(root, '缺失后重试'); const retryId = await begin('导出文档及资源', retryTarget); fs.renameSync(held, original);
    await button('重新核实缺失资源（固定快照）'); await phase('ready');
    check('T9 restored resource recheck retains same snapshot/authorization and clears issues', await evaluate(`document.querySelector('[data-export-id]').dataset.exportId===${JSON.stringify(retryId)} && !![...document.querySelectorAll('.export-dialog button')].find(n=>n.textContent==='确认发布导出')`));
    await publish(); captureOutput(retryTarget); await dismiss();
  } finally { if (fs.existsSync(held)) fs.renameSync(held, original); }
  // External and unauthorized references are retained and explicitly require partial consent.
  const unknownId = crypto.randomUUID(); const external = cleanSource + `[未授权](${resourceUri(unknownId)})\r\n![相邻](./相邻.png)\r\n![远程](https://markdown-t9.invalid/track.png)\r\n[本地](file:///C:/private.txt)\r\n[未知](other:value)\r\n`;
  await setDraft(external); const externalTarget = path.join(root, '外部引用包'); await begin('导出文档及资源', externalTarget); await publish(true);
  const externalReport = readJson(path.join(externalTarget, 'issues.json')), externalText = fs.readFileSync(path.join(externalTarget, 'document.md'), 'utf8');
  check('T9 unauthorized ID, adjacent, remote, file and unknown scheme remain original with issues', externalReport.issues.length === 5 && externalText.endsWith(external.slice(cleanSource.length)) && !externalReport.complete);
  captureOutput(externalTarget); await dismiss();
  // Preparing then cancelling removes only this operation's staging; no destination pollution.
  const cancelled = path.join(root, '取消包'); const cancelId = await begin('导出文档及资源', cancelled); await button('取消导出'); await phase('cancelled');
  check('T9 cancellation cleans exactly unpublished own staging and no destination', !fs.existsSync(cancelled) && !fs.existsSync(path.join(root, '.mosaicmind-export-' + cancelId)) && fs.existsSync(bundle)); await dismiss();
  outputTo(null); await show(); await button('导出 Markdown'); await phase('cancelled'); check('T9 native selection cancellation publishes no output', !fs.existsSync(cancelled)); await dismiss();
  // Continue editing after fixed snapshot while a raw export waits for publication.
  const fixed = path.join(root, '固定草稿.md'); const fixedId = await begin('导出 Markdown', fixed); await button('返回编辑'); await until(`!document.querySelector('dialog[open]')`);
  await evaluate(`${editorView}.dispatch({selection:{anchor:${editorView}.state.doc.length}});${editorView}.focus()`); await call('Input.insertText', { text: '导出期间继续编辑。' });
  await show(); check('T9 later input leaves original export identity fixed', await evaluate(`document.querySelector('[data-export-id]').dataset.exportId`) === fixedId); await publish();
  check('T9 raw output is the pre-edit fixed snapshot and current draft retains later input', fs.readFileSync(fixed).equals(Buffer.from('\ufeff' + external)) && await evaluate(editorSource) === normalize(external + '导出期间继续编辑。'));
  captureOutput(fixed); await dismiss();
  // Restore the explicitly changed test draft through actual input; fixed failed save is retried
  // through the existing body UI, then the latest source is independently committed.
  await setDraft(base); await execute('DROP TRIGGER t9_body_failure');
  await evaluate(`[...document.querySelectorAll('.error-banner button')].find(n=>n.textContent==='重试').click()`); await saved();
  check('T9 existing fixed body retry followed by latest draft preserves the original T8 source', JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [resourceExpected.targetId]))[0].content_json).source === base);
  resourceExpected.versions = await rows('SELECT * FROM note_versions WHERE note_id=$1 ORDER BY revision', [resourceExpected.targetId]);
  resourceExpected.bodyReceipts = await rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.id')=$1 ORDER BY operation_id", [resourceExpected.targetId]);
  fs.writeFileSync(path.join(output, 'resource-expected.json'), JSON.stringify(resourceExpected, null, 2));
  check('T9 every managed source file remains byte-identical', managedBefore.every(item => fs.readFileSync(path.join(assetsRoot, item.name)).toString('hex') === item.hex));
  nativeSize(760, 560); await show(); await screenshot('52-t9-dark-760x560');
  check('T9 minimum-window dialog and export entry fit and support visible keyboard focus', await evaluate(`(()=>{const r=document.querySelector('.export-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth})()`));
  await key('Tab', 'Tab'); check('T9 export dialog keyboard focus stays visible', await evaluate(`!!document.activeElement.closest('.export-dialog') && getComputedStyle(document.activeElement).outlineStyle!=='none'`));
  await button('返回编辑'); await click('切换浅色主题'); await show(); await screenshot('53-t9-light-760x560'); await dismiss(); await click('切换深色主题'); nativeSize(1600, 900);
  await openTitle(title);
  // Leave a real unpublished export for normal-close cleanup; no raw direct service invocation.
  const closeTarget = path.join(root, '关闭时取消.md'); const closeId = await begin('导出 Markdown', closeTarget); await button('返回编辑');
  return { captures, source: cleanSource, external, bundle, targetId: resourceExpected.targetId, base, beforeExport, managedBefore, closeTarget, closeStage: path.join(root, '.mosaicmind-export-' + closeId), missingId,
    driverBoundary: 'Actual UI mode/confirm/cancel/retry and actual editor input. Only native Save-result values are injected into isolated T9 process via environment manifest; no direct repository/export-service calls or SQL resource seeds. SQL trigger injects body failure; disk file is temporarily renamed to exercise missing-resource handling. No real IME, OS Save keyboard/mouse, ACL/full disk, or external reader GUI claims.' };
}
export async function restartExportChecks(ctx) {
  const expected = readJson(path.join(ctx.output, 'export-expected.json'));
  for (const capture of expected.captures) for (const f of capture.files) {
    const actual = fs.readFileSync(capture.directory ? path.join(capture.target, f.name) : capture.target);
    ctx.check('T9 genuinely restarted process leaves standalone output fully usable: ' + path.basename(capture.target) + '/' + f.name, actual.toString('hex') === f.hex);
  }
  ctx.check('T9 normal close removes unpublished export stage without publishing destination', !fs.existsSync(expected.closeStage) && !fs.existsSync(expected.closeTarget));
  await ctx.openTitle('资源测试文档'); ctx.check('T9 restart preserves complete original business source', await ctx.evaluate(ctx.editorSource) === normalize(expected.base)); await ctx.openTitle(ctx.mainTitle);
}
