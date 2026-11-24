import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { previewPhase } from './markdown-t12-preview.mjs';
import { interactionChecks,performanceChecks } from './markdown-t5-smoke.mjs';
import { organizationChecks } from './markdown-t6-smoke.mjs';
import { importChecks } from './markdown-t7-smoke.mjs';
import { resourceChecks } from './markdown-t8-smoke.mjs';
import { exportChecks } from './markdown-t9-smoke.mjs';
import { fileCommand } from './workbench-menu.mjs';

export async function editPhase(ctx) {

    ctx.check('new isolated database is empty', (await ctx.rows('SELECT id FROM notes')).length === 0);
    if (await ctx.evaluate(`!!document.querySelector('button[aria-label="切换深色主题"]')`)) await ctx.click('切换深色主题');
    ctx.check('theme screenshots start from an explicit dark theme', await ctx.evaluate(`document.documentElement.dataset.theme==='dark'`));
    await ctx.click('新建笔记'); await ctx.until('!!document.querySelector(".cm-content")');
    ctx.check('production Markdown uses the Cherry host', await ctx.evaluate(`document.querySelector('.markdown-panel')?.dataset.editor==='cherry' && !!document.querySelector('.markdown-source .cm-editor')`));
    await ctx.click('页面与阅读'); await ctx.until(`!!document.querySelector('[aria-label="正文输入方式"]')`);
    await ctx.evaluate(`(()=>{const node=document.querySelector('[aria-label="正文输入方式"]');node.value='standard';node.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await ctx.until('!document.querySelector(".markdown-native-input")'); await ctx.click('页面与阅读');
    const title = `Markdown Release 中文 ${Date.now()}`;
    await ctx.input('.title-input', title);
    const source = ctx.withPreview ? '---\ntitle: 不写入标题\n---\n\n# 中文 🧩 e\u0301\n\n**加粗** *强调* ~~删除~~ `inline`  \n硬换行\n\n> 引用\n\n---\n\n1. 外层\n   - 内层\n\n- [x] GFM\n- [ ] 待办\n\n| 名称 | 值 |\n| :--- | ---: |\n| a \\| b | 内容 |\n\n```unknown-lang\n# literal\n- [x] fence literal\n```\n\n~~~js\nconst value = "安全高亮";\n~~~\n\n```mermaid\ngraph TD; A-->B\n```\n\n[外链](https://example.com/) [危险](javascript:alert%281%29) [文件](file:///C:/secret) [IPC](ipc://invoke)\n\n![远程](https://markdown-t4.invalid/tracker.png)\n![绝对](file:///C:/secret.png)\n![穿越](../../secret.png)\n\n<script>window.__markdownPwned=1</script>\n<svg onload="window.__markdownPwned=1"><foreignObject>evil</foreignObject></svg>\n<iframe src="https://markdown-t4.invalid/frame"></iframe>\n\n$x^2$ [^n]\n\n[^n]: 脚注原文\n\n:::未知语法\n[[保留|别名]]\n:::\n' : '# 中文 🧩 e\u0301  \n\n```custom-lang\n# literal\n```\n\n1. 外层\n   - 内层\n\n- [x] GFM\n\n:::未知语法\n[[保留|别名]]\n:::\n';
    await ctx.input('.cm-content', source);
    ctx.check('real CodeMirror displays complete source', await ctx.evaluate(ctx.editorSource) === source);
    await ctx.saved();
    let current = (await ctx.rows('SELECT * FROM notes WHERE title=$1', [title]))[0];
    ctx.check('native SQLite stores the exact Markdown source', JSON.parse(current.content_json).source === source && current.plain_text === source);
    if (ctx.withPreview) {
      if (ctx.withInteractions) {
        const actual = ctx.nativeSize(1600, 900);
        ctx.check('wide pointer tests use the matching native viewport', actual.clientWidth === 1600 * actual.dpi / 96 && actual.clientHeight === 900 * actual.dpi / 96, actual);
      }
      await ctx.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
      await ctx.previewChecks();
      ctx.check('wide mode displays source and preview columns', await ctx.evaluate(`document.querySelector('.markdown-source').getBoundingClientRect().width>200 && document.querySelector('.markdown-preview-pane').getBoundingClientRect().width>200`));
      await ctx.screenshot('00-live-split-dark');
      await ctx.evaluate(`window.__t4Editor=document.querySelector('.cm-content').cmTile.root.view; window.__t4Editor.dispatch({selection:{anchor:4,head:9}}); window.__t4Selection=window.__t4Editor.state.selection.toJSON()`);
      for (const mode of ['阅读预览', '源码', '即时编辑', '分栏']) await ctx.displayMode(mode);
      ctx.check('display toggles and preview preserve instance and selection', await ctx.evaluate(`window.__t4Editor===document.querySelector('.cm-content').cmTile.root.view && JSON.stringify(window.__t4Editor.state.selection.toJSON())===JSON.stringify(window.__t4Selection)`) && await ctx.evaluate(ctx.editorSource) === source);
      let refused = false;
      try { await ctx.invoke('open_markdown_link', { url: 'file:///C:/secret' }); } catch { refused = true; }
      ctx.check('native link command rejects disk URLs', refused);
      const requestsBeforeClick = ctx.networkRequests.length;
      await ctx.evaluate(`document.querySelector('.markdown-preview-body [role=link]').click()`);
      for (let i = 0; i < 20 && !ctx.networkRequests.slice(requestsBeforeClick).some(url => url.includes('open_markdown_link')); i++) await ctx.wait(100);
      await ctx.wait(300);
      ctx.check('explicit external activation invokes native command without WebView navigation', ctx.networkRequests.slice(requestsBeforeClick).some(url => url.includes('open_markdown_link')) && await ctx.evaluate(`!document.querySelector('.markdown-preview [role=alert]') && location.hostname==='tauri.localhost'`));
      await ctx.evaluate('document.querySelector(".cm-content").focus()');
    }
    await ctx.key('z', 'KeyZ', 2); // Ctrl+Z
    ctx.check('CodeMirror undo removes the inserted source', await ctx.evaluate(ctx.editorSource) === '');
    await ctx.key('y', 'KeyY', 2); // Windows Ctrl+Y redo
    ctx.check('CodeMirror redo restores full source', await ctx.evaluate(ctx.editorSource) === source);
    await ctx.tab('知识图谱'); await ctx.tab('文档');
    ctx.check('source and undo survive graph round trip', await ctx.evaluate(ctx.editorSource) === source && await ctx.evaluate('!document.querySelector(\'button[aria-label="撤销编辑"]\').disabled'));
    await ctx.saved();
    if (ctx.withInteractions) ctx.appearance = await interactionChecks({ evaluate: ctx.evaluate, call: ctx.call, check: ctx.check, click: ctx.click, key: ctx.key, input: ctx.input, wait: ctx.wait, until: ctx.until, previewReady: ctx.previewReady, screenshot: ctx.screenshot, rows: ctx.rows, execute: ctx.execute, saved: ctx.saved, source, editorSource: ctx.editorSource, editorView: ctx.editorView });
    await ctx.execute(`CREATE TRIGGER markdown_smoke_failure BEFORE UPDATE ON notes WHEN OLD.id='${current.id}' BEGIN SELECT RAISE(ABORT,'markdown_smoke_disk_failure'); END`);
    await ctx.evaluate('document.querySelector(".cm-content").focus()'); await ctx.key('End', 'End', 2);
    await ctx.call('Input.insertText', { text: '保存失败仍保留  \n' });
    const failedSource = source + '保存失败仍保留  \n';
    await ctx.until('document.querySelector(".statusbar")?.textContent.includes("保存失败")');
    ctx.check('failed save retains visible complete draft and feedback', await ctx.evaluate(ctx.editorSource) === failedSource && await ctx.evaluate('!!document.querySelector(".error-banner[role=alert]")'));
    ctx.check('failed save leaves native SQLite content unchanged', JSON.parse((await ctx.rows('SELECT content_json FROM notes WHERE id=$1', [current.id]))[0].content_json).source === source);
    await ctx.screenshot('01-save-failure');
    await ctx.invoke('plugin:window|close', { label: 'main' }); await ctx.wait(500);
    ctx.check('normal close is prevented while body saving fails', await ctx.evaluate('!!document.querySelector(".app-shell")'));
    await ctx.execute('DROP TRIGGER markdown_smoke_failure');
    await ctx.evaluate('[...document.querySelectorAll(".error-banner button")].find(node=>node.textContent==="重试").click()'); await ctx.saved();
    ctx.check('retry persists exact failed draft', JSON.parse((await ctx.rows('SELECT content_json FROM notes WHERE id=$1', [current.id]))[0].content_json).source === failedSource);
    if (ctx.withPreview) { await ctx.previewReady(); ctx.check('save receipts and preview updates preserve editor instance', await ctx.evaluate(`window.__t4Editor===document.querySelector('.cm-content').cmTile.root.view`)); }
    await fileCommand(ctx.evaluate, ctx.until, '本地备份与恢复…');
    await ctx.until('[...document.querySelectorAll(".backup-dialog button")].some(node=>node.textContent==="创建本地备份"&&!node.disabled)');
    await ctx.evaluate('[...document.querySelectorAll("dialog button")].find(node=>node.textContent==="创建本地备份").click()');
    await ctx.until('document.querySelector("[data-backup-phase]")?.dataset.backupPhase==="complete"');
    ctx.check('T12 backup includes committed Markdown without omitting it', await ctx.evaluate('document.querySelector(".backup-output")?.textContent.includes("回读验证")')); await ctx.screenshot('02-document-backup');
    await ctx.evaluate('[...document.querySelectorAll(".backup-dialog button")].find(node=>node.textContent==="返回编辑").click()');
    const legacyId = crypto.randomUUID();
    const legacyDocument = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧富文本中文 🧩', marks: [{ type: 'bold' }] }] }] };
    await ctx.execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)', [legacyId, '旧富文本 Release', JSON.stringify(legacyDocument), '旧富文本中文 🧩', new Date().toISOString()]);
    await ctx.openTitle('旧富文本 Release'); await ctx.until('!!document.querySelector(".prose-editor")');
    ctx.check('legacy rich text opens with original bold mark', await ctx.evaluate('document.querySelector(".prose-editor").textContent') === '旧富文本中文 🧩' && await ctx.evaluate('document.querySelector(".prose-editor strong")?.textContent') === '旧富文本中文 🧩');
    await ctx.evaluate('document.querySelector(".prose-editor").focus()'); await ctx.key('End', 'End', 2); await ctx.call('Input.insertText', { text: '继续编辑' }); await ctx.saved();
    const legacyEdited = JSON.parse((await ctx.rows('SELECT content_json FROM notes WHERE id=$1', [legacyId]))[0].content_json);
    ctx.check('legacy editing retains TipTap format', legacyEdited.format === 'tiptap' && legacyEdited.document.content[0].content.some(node => node.text.includes('继续编辑')));
    await ctx.openTitle(title); await ctx.until('!!document.querySelector(".cm-content")');
    ctx.check('reopening Markdown retains full source', await ctx.evaluate(ctx.editorSource) === failedSource);
    if (ctx.withPreview) await ctx.previewChecks();
    await ctx.call('Emulation.setDeviceMetricsOverride', { width: 760, height: 560, deviceScaleFactor: 1, mobile: false });
    if (ctx.withInteractions) {
      const actual = ctx.nativeSize(760, 560);
      ctx.check('T5 native minimum window size applied', actual.clientWidth === 760 * actual.dpi / 96 && actual.clientHeight === 560 * actual.dpi / 96, actual);
      await ctx.click('页面与阅读');
      const settingsUsable = await ctx.evaluate(`document.querySelector('.markdown-settings').getBoundingClientRect().height>40 && document.documentElement.scrollWidth<=innerWidth`);
      await ctx.screenshot('12a-t5-settings-760x560'); await ctx.click('页面与阅读'); await ctx.click('展开快速导航'); await ctx.click('展开文档目录');
      const outlineUsable = await ctx.evaluate(`document.querySelector('.markdown-outline').getBoundingClientRect().height>20`);
      await ctx.screenshot('12b-t5-outline-760x560'); await ctx.evaluate(`${ctx.editorView}.focus()`); await ctx.key('f', 'KeyF', 2);
      await ctx.screenshot('12-t5-controls-760x560');
      const minimumGeometry = await ctx.evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,find:!!document.querySelector('.markdown-find'),editorHeight:${ctx.editorView}.scrollDOM.clientHeight})`);
      ctx.check('T5 minimum viewport controls remain available without page overflow', settingsUsable && outlineUsable && minimumGeometry.scrollWidth<=minimumGeometry.width && minimumGeometry.find && minimumGeometry.editorHeight>=100, minimumGeometry);
      await ctx.evaluate(`document.querySelector('.markdown-find [main-field]').focus()`); await ctx.evaluate(`document.querySelector('.markdown-find [main-field]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    }
    ctx.check('minimum viewport has editable area without page overflow', await ctx.evaluate('document.documentElement.scrollWidth<=innerWidth && document.querySelector(".cm-content").getBoundingClientRect().width>100'));
    await ctx.screenshot('03-dark-760x560');
    await ctx.click('切换浅色主题'); await ctx.screenshot('04-light-760x560');
    if (ctx.withPreview) {await previewPhase(ctx);}
    await ctx.call('Emulation.clearDeviceMetricsOverride');
    if (ctx.withInteractions && !ctx.withOrganization) {
      ctx.nativeSize(1600, 900);
      const performanceResult = await performanceChecks({ evaluate: ctx.evaluate, call: ctx.call, check: ctx.check, input: ctx.input, key: ctx.key, until: ctx.until, previewReady: ctx.previewReady, saved: ctx.saved, editorView: ctx.editorView, editorSource: ctx.editorSource, os, execute: ctx.execute, openTitle: ctx.openTitle, record: value => fs.writeFileSync(path.join(ctx.output, 'performance-progress.json'), JSON.stringify(value, null, 2)) });
      fs.writeFileSync(path.join(ctx.output, 'performance.json'), JSON.stringify(performanceResult, null, 2));
      await ctx.openTitle(title); await ctx.until('!!document.querySelector(".cm-content")'); await ctx.previewReady();
      ctx.check('T5 large-document measurements leave original complete source intact', await ctx.evaluate(ctx.editorSource) === failedSource);
    }
    if (ctx.withOrganization) {
      ctx.nativeSize(1600, 900);
      ctx.organization = await organizationChecks({ evaluate: ctx.evaluate, call: ctx.call, check: ctx.check, click: ctx.click, key: ctx.key, input: ctx.input, wait: ctx.wait, until: ctx.until, screenshot: ctx.screenshot, rows: ctx.rows, execute: ctx.execute, saved: ctx.saved, source: failedSource, editorSource: ctx.editorSource, editorView: ctx.editorView, openTitle: ctx.openTitle, title, legacyId, nativeSize: ctx.nativeSize });
      fs.writeFileSync(path.join(ctx.output, 'organization-expected.json'), JSON.stringify(ctx.organization, null, 2));
    }
    if (ctx.withImport) {
      const imported = await importChecks({ evaluate: ctx.evaluate, call: ctx.call, check: ctx.check, click: ctx.click, key: ctx.key, input: ctx.input, wait: ctx.wait, until: ctx.until, screenshot: ctx.screenshot, rows: ctx.rows, execute: ctx.execute, saved: ctx.saved, editorSource: ctx.editorSource, editorView: ctx.editorView, openTitle: ctx.openTitle, title, nativeSize: ctx.nativeSize, output: ctx.output, organization: ctx.organization });
      fs.writeFileSync(path.join(ctx.output, 'import-expected.json'), JSON.stringify(imported, null, 2));
      ctx.organization.metadata = await ctx.rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id');
      ctx.organization.folders = await ctx.rows('SELECT id,project_id,parent_id,name,deleted_at FROM folders ORDER BY id');
      fs.writeFileSync(path.join(ctx.output, 'organization-expected.json'), JSON.stringify(ctx.organization, null, 2));
    }
    if (ctx.withResources) {
      const resources = await resourceChecks({ evaluate: ctx.evaluate, call: ctx.call, check: ctx.check, click: ctx.click, key: ctx.key, input: ctx.input, wait: ctx.wait, until: ctx.until, screenshot: ctx.screenshot, rows: ctx.rows, execute: ctx.execute, saved: ctx.saved, editorSource: ctx.editorSource, editorView: ctx.editorView, openTitle: ctx.openTitle, title, nativeSize: ctx.nativeSize, output: ctx.output, organization: ctx.organization, displayMode: ctx.displayMode });
      fs.writeFileSync(path.join(ctx.output, 'resource-expected.json'), JSON.stringify(resources, null, 2));
      ctx.organization.metadata = await ctx.rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id');
      fs.writeFileSync(path.join(ctx.output, 'organization-expected.json'), JSON.stringify(ctx.organization, null, 2));
    }
    if (ctx.withExport) {
      const exported = await exportChecks({ evaluate: ctx.evaluate, call: ctx.call, check: ctx.check, click: ctx.click, key: ctx.key, input: ctx.input, wait: ctx.wait, until: ctx.until, screenshot: ctx.screenshot, rows: ctx.rows, execute: ctx.execute, saved: ctx.saved, editorSource: ctx.editorSource, editorView: ctx.editorView, openTitle: ctx.openTitle, title, nativeSize: ctx.nativeSize, output: ctx.output });
      fs.writeFileSync(path.join(ctx.output, 'export-expected.json'), JSON.stringify(exported, null, 2));
    }
    // Leave a dirty final transaction; the runner requests a native normal close immediately.
    await ctx.evaluate('document.querySelector(".cm-content").focus()'); await ctx.key('End', 'End', 2);
    await ctx.call('Input.insertText', { text: '正常关闭瞬间补写。  \n' });
    ctx.expected = { id: current.id, title, source: failedSource + '正常关闭瞬间补写。  \n', appId: ctx.appId, legacyId, legacyEdited, textFormat: JSON.parse(current.content_json).textFormat, ...(ctx.appearance ? { appearance: ctx.appearance } : {}) };
    ctx.check('final close draft is visible', await ctx.evaluate(ctx.editorSource) === ctx.expected.source);
    fs.writeFileSync(path.join(ctx.output, 'expected.json'), JSON.stringify(ctx.expected, null, 2));

}
