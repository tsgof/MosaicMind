// Called by the existing guarded, isolated Release runner. Helpers use the same CDP session.
export async function interactionChecks({ evaluate, call, check, click, key, input, wait, until, previewReady, screenshot, rows, execute, saved, source, editorSource, editorView }) {
  await evaluate(`void(window.__t5Editor=${editorView})`);
  const offset = source.indexOf('保留');
  await evaluate(`${editorView}.dispatch({selection:{anchor:${offset + 2},head:${offset}}})`);
  await click('加粗');
  const bold = source.slice(0, offset) + '**保留**' + source.slice(offset + 2);
  check('T5 toolbar applies local format and restores reverse selection and focus', await evaluate(editorSource) === bold && await evaluate(`${editorView}.state.selection.main.anchor>${editorView}.state.selection.main.head && document.activeElement.classList.contains('cm-content')`));
  await key('z', 'KeyZ', 2); check('T5 toolbar is one undo with full source restored', await evaluate(editorSource) === source);
  await key('b', 'KeyB', 2); check('T5 keyboard shares bold command', await evaluate(editorSource) === bold);
  await key('z', 'KeyZ', 2);
  await key('h', 'KeyH', 2);
  await until('!!document.querySelector(".markdown-find")');
  check('T5 Ctrl+H scopes to current document replacement field', await evaluate('document.activeElement.getAttribute("aria-label")==="替换为"'));
  await input('.markdown-find textarea[aria-label="查找文本"]', '文');
  await input('.markdown-find textarea[aria-label="替换为"]', '替换 🧩 e\u0301');
  const count = source.split('文').length - 1;
  check('T5 replace all explicitly shows current affected count', await evaluate(`document.querySelector('.markdown-find [role=status]').textContent.includes('/ ${count}') && [...document.querySelectorAll('.markdown-find button')].some(n=>n.getAttribute('aria-label')==='全部替换（${count} 项）')`));
  await evaluate(`Array.from(document.querySelectorAll('.markdown-find button')).find(n=>n.dataset.action==='replaceAll').click()`);
  check('T5 replace all uses the complete current source', await evaluate(editorSource) === source.replaceAll('文', '替换 🧩 e\u0301'));
  await evaluate(`${editorView}.focus()`); await key('z', 'KeyZ', 2);
  check('T5 replace all restores the exact full source in one undo', await evaluate(editorSource) === source);
  await key('y', 'KeyY', 2); check('T5 redo restores all replacements', await evaluate(editorSource) === source.replaceAll('文', '替换 🧩 e\u0301'));
  await key('z', 'KeyZ', 2);
  await input('.markdown-find textarea[aria-label="查找文本"]', 'GFM');
  await evaluate(`${editorView}.focus()`); await key('End', 'End', 2); await call('Input.insertText', { text: ' GFM' });
  check('T5 typing while search is open refreshes matches immediately', await evaluate(`document.querySelector('.markdown-find [role=status]').textContent.includes('/ 2')`));
  await key('z', 'KeyZ', 2); check('T5 search edit undo preserves source and original count', await evaluate(editorSource) === source && await evaluate(`document.querySelector('.markdown-find [role=status]').textContent.includes('/ 1')`));
  await evaluate(`document.querySelector('.markdown-find textarea').focus()`); await key('Escape', 'Escape');
  check('T5 Escape closes search and returns editor focus', await evaluate('!document.querySelector(".markdown-find") && document.activeElement.classList.contains("cm-content")'));
  await key('End', 'End', 2); await call('Input.insertText', { text: '\n## 目录同名 🧩\n\n## 目录同名 🧩\n' }); await previewReady();
  await click('展开文档目录');
  await until(`document.querySelectorAll('.markdown-outline button').length>=3`);
  const beforeJump = await evaluate(editorSource);
  const target = beforeJump.lastIndexOf('## 目录同名');
  await evaluate(`Array.from(document.querySelectorAll('.markdown-outline button')).filter(n=>n.textContent==='目录同名 🧩').at(-1).click()`);
  check('T5 duplicate AST headings have unique keys and jump to the correct source line without editing', await evaluate(`${editorView}.state.selection.main.head===${target} && new Set(Array.from(document.querySelectorAll('.markdown-outline button')).map(n=>n.dataset.outlineKey)).size===document.querySelectorAll('.markdown-outline button').length`) && await evaluate(editorSource) === beforeJump);
  await screenshot('09-t5-outline');
  await evaluate(`${editorView}.focus()`); await key('z', 'KeyZ', 2); check('T5 TOC jump preserves undo history', await evaluate(editorSource) === source);
  await click('收起文档目录'); await previewReady();
  await click('页面与阅读');
  const select = async (label, value) => evaluate(`(() => { const n=document.querySelector('select[aria-label=${JSON.stringify(label)}]'); n.value=${JSON.stringify(value)}; n.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const range = async (label, value) => evaluate(`(() => { const n=document.querySelector('input[aria-label=${JSON.stringify(label)}]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,${JSON.stringify(String(value))}); n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  const checkbox = async text => evaluate(`Array.from(document.querySelectorAll('.markdown-settings label')).find(n=>n.textContent.includes(${JSON.stringify(text)})).querySelector('input').click()`);
  await evaluate(`window.__t5Selection=${editorView}.state.selection.toJSON()`);
  await select('编辑字体', 'serif'); await select('编辑字号', '20'); await range('编辑宽度', 920); await range('分栏比例', 60); await checkbox('自动换行');
  await checkbox('双向滚动同步');
  await until(`document.querySelector('.markdown-settings [role=status]').textContent==='外观已保存'`);
  check('T5 settings reconfigure the same instance, selection and full source', await evaluate(`${editorView}===window.__t5Editor && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t5Selection) && getComputedStyle(${editorView}.scrollDOM).fontSize==='20px'`) && await evaluate(editorSource) === source);
  await previewReady();
  await evaluate(`document.querySelector('.markdown-preview-pane').scrollTop=0; ${editorView}.scrollDOM.scrollTop=0`); await wait(350);
  await evaluate(`${editorView}.scrollDOM.scrollTop=${editorView}.scrollDOM.scrollHeight/2`); await wait(400);
  check('T5 disabled scroll sync leaves the preview position untouched', await evaluate(`document.querySelector('.markdown-preview-pane').scrollTop===0`));
  await checkbox('双向滚动同步');
  await evaluate(`${editorView}.scrollDOM.scrollTop=0`); await wait(350);
  await evaluate(`window.__t5ScrollSelection=${editorView}.state.selection.toJSON(); window.__t5ScrollEvents=0; document.querySelector('.markdown-preview-pane').addEventListener('scroll',()=>window.__t5ScrollEvents++); ${editorView}.scrollDOM.addEventListener('scroll',()=>window.__t5ScrollEvents++); ${editorView}.scrollDOM.scrollTop=${editorView}.scrollDOM.scrollHeight*0.7`); await wait(450);
  check('T5 source scroll locates preview blocks without selection transactions or looping', await evaluate(`document.querySelector('.markdown-preview-pane').scrollTop>0 && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t5ScrollSelection) && window.__t5ScrollEvents<12`));
  const position = await evaluate(`(() => {const r=document.querySelector('.markdown-preview-pane').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const beforeReverse = await evaluate(`${editorView}.scrollDOM.scrollTop`);
  await call('Input.dispatchMouseEvent', { type: 'mouseWheel', ...position, deltaX: 0, deltaY: -4000 }); await wait(500);
  check('T5 user preview scroll moves source without changing selection', await evaluate(`${editorView}.scrollDOM.scrollTop<${beforeReverse} && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t5ScrollSelection)`));
  check('T5 local controls and scrolling leave fixed workbench chrome at its viewport origin', await evaluate(`document.querySelector('.workspace-grid').scrollTop===0 && document.querySelector('.main-panel').getBoundingClientRect().top>=document.querySelector('.topbar').getBoundingClientRect().bottom`));
  await checkbox('双向滚动同步');
  await execute("CREATE TRIGGER markdown_setting_failure BEFORE UPDATE ON app_settings WHEN OLD.key='markdown.editor.appearance.v1' BEGIN SELECT RAISE(ABORT,'t5_settings_disk_failure'); END");
  await select('编辑字号', '22'); await until(`document.querySelector('.markdown-setting-error')?.textContent.includes('外观设置保存失败')`);
  check('T5 settings failure reports concrete feedback without pretending persisted success', await evaluate(`document.querySelector('.markdown-setting-error').textContent.includes('t5_settings_disk_failure') && document.querySelector('.markdown-settings [role=status]').textContent!=='外观已保存'`));
  await screenshot('10-t5-settings-failure'); await execute('DROP TRIGGER markdown_setting_failure');
  await evaluate(`document.querySelector('.markdown-setting-error button').click()`); await until(`!document.querySelector('.markdown-setting-error')`); await select('编辑字号', '20');
  await until(`document.querySelector('.markdown-settings [role=status]').textContent==='外观已保存'`);
  const settings = JSON.parse((await rows('SELECT value_json FROM app_settings WHERE key=$1', ['markdown.editor.appearance.v1']))[0].value_json);
  check('T5 native SQLite contains all typed appearance settings', settings.font === 'serif' && settings.fontSize === 20 && settings.width === 920 && settings.split === 60 && settings.wrap === false && settings.sync === false, settings);
  await screenshot('11-t5-settings-wide'); await click('页面与阅读');
  await evaluate(`${editorView}.focus()`); await key('z', 'KeyZ', 2);
  check('T5 settings and panel toggles preserve the original insertion history', await evaluate(editorSource) === '');
  await key('y', 'KeyY', 2); check('T5 history redo restores the exact original source after settings', await evaluate(editorSource) === source);
  await saved();
  return settings;
}

export async function performanceChecks({ evaluate, call, check, input, key, until, previewReady, saved, editorView, editorSource, os, record, execute, openTitle }) {
  const samples = [];
  const seed = '# 测量 heading 🧩\n\n中文 writing e\u0301 **bold** and ordinary words.  \n下一行\n\n```text\n# literal\ncode\n```\n\n';
  for (const target of ['100000 Unicode code points', '1048576 UTF-8 bytes']) {
    let source;
    if (target.startsWith('100000')) source = Array.from(seed.repeat(Math.ceil(100000 / Array.from(seed).length))).slice(0, 100000).join('');
    else {
      const repeats = Math.floor(1048576 / Buffer.byteLength(seed)); source = seed.repeat(repeats); source += 'x'.repeat(1048576 - Buffer.byteLength(source));
    }
    const title = 'T5 初测 ' + target;
    await execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)', [crypto.randomUUID(), title, JSON.stringify({ format: 'markdown', schemaVersion: 1, source, textFormat: { encoding: 'utf-8', bom: false, eol: 'lf' } }), source, new Date().toISOString()]);
    await evaluate(`window.__t5InsertStarted=performance.now()`);
    const wall = performance.now(); await openTitle(title);
    await until(`!!document.querySelector('.cm-content') && ${editorView}.state.doc.length===${source.length} && document.querySelector('.cm-content').getAttribute('contenteditable')==='true'`);
    const openToFrameMs = await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-window.__t5InsertStarted)))');
    const cdpOpenWallMs = performance.now() - wall;
    await previewReady();
    const initialPreviewMs = await evaluate('performance.now()-window.__t5InsertStarted');
    const inputFrameMs = [], previewMs = [], searchMs = [];
    for (let n = 0; n < 5; n++) {
      await evaluate(`${editorView}.focus()`); await key('End', 'End', 2);
      await evaluate(`window.__t5Keystroke=performance.now()`); await call('Input.insertText', { text: '测' });
      inputFrameMs.push(await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-window.__t5Keystroke)))'));
      await previewReady(); previewMs.push(await evaluate('performance.now()-window.__t5Keystroke'));
    }
    await evaluate(`${editorView}.focus()`); await key('f', 'KeyF', 2);
    for (const query of ['writing', '中文', 'code']) {
      const started = performance.now(); await input('.markdown-find textarea[aria-label="查找文本"]', query);
      searchMs.push(performance.now() - started);
    }
    await evaluate(`document.querySelector('.markdown-find [main-field]').focus()`); await key('Escape', 'Escape');
    const actual = await evaluate(editorSource);
    check(`T5 ${target} remains editable, searchable and saves full source`, actual === source + '测'.repeat(5), { expectedUnits: (source + '测'.repeat(5)).length, actualUnits: actual.length });
    await saved();
    const sorted = [...inputFrameMs].sort((a,b)=>a-b);
    samples.push({ target, utf16Units: source.length, unicodeCodePoints: Array.from(source).length, utf8Bytes: Buffer.byteLength(source), lines: source.split('\n').length, openToFrameMs, cdpOpenWallMs, initialPreviewMs, inputFrameMs, inputFrameP95Ms: sorted[Math.ceil(sorted.length * .95)-1], previewMs, searchMs });
    record?.({ incomplete: true, samples });
  }
  return { measuredAt: new Date().toISOString(), machine: { platform: os.platform(), release: os.release(), cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, ramBytes: os.totalmem(), browser: await call('Browser.getVersion'), viewport: await evaluate('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,hardwareConcurrency:navigator.hardwareConcurrency})') },
    method: 'Isolated Release WebView2. Seed each sample through native SQLite after app-ID verification, then open through the actual search/list UI; open-to-frame includes UI search and polling. Five actual CDP Input.insertText single-character edits and next requestAnimationFrame. End-to-end preview observed at 100 ms polling including 150 ms debounce. Search includes CDP/UI update round trips. Bulk typing injection is excluded: a prior 100k CDP single insert hung Chromium editing. No real IME, clipboard, continuous-use, memory-budget or T13 claim.', samples };
}
