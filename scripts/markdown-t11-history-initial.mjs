import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
import { fileCommand } from './workbench-menu.mjs';

export async function initialPhase(ctx) {

    ctx.check('fresh database and private journal are empty',(await ctx.rows('SELECT id FROM notes')).length===0&&ctx.journal().length===0);
    prepareResourceFixtures(ctx.output);const fixture=ctx.readJson(path.join(ctx.output,'resource-fixtures.json'));
    fs.writeFileSync(path.join(ctx.output,'native-selection.json'),JSON.stringify([fixture.document]));
    const resourceFiles=[fixture.files.find(f=>f.relative.endsWith('.png')),fixture.files.find(f=>f.relative.endsWith('.txt'))];
    fs.writeFileSync(path.join(ctx.output,'native-resource-selection.json'),JSON.stringify(resourceFiles.map(f=>f.filename)));
    await fileCommand(ctx.evaluate,ctx.until,'Markdown 文档…','从磁盘导入');await ctx.until(`!!document.querySelector('.markdown-import-dialog[open]')`);await ctx.button('确认导入','.markdown-import-dialog');await ctx.until(`!!document.querySelector('.markdown-import-results li button')`);
    const id=await ctx.evaluate(`document.querySelector('.markdown-import-results li small:last-of-type').textContent.replace('文档 ID：','')`);
    await ctx.evaluate(`document.querySelector('.markdown-import-results li button').click()`);await ctx.until(`!!document.querySelector('.cm-content')&&!document.querySelector('dialog[open]')`);
    await ctx.evaluate(`${ctx.editor}.dispatch({selection:{anchor:${ctx.editor}.state.doc.length}})`);
    await ctx.click('插入当前文档资源');await ctx.until(`!!document.querySelector('.resource-dialog[open]')`);await ctx.button('确认准备资源','.resource-dialog');await ctx.until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===2`);
    await ctx.button('插入就绪项到当前光标','.resource-dialog');await ctx.until(`!document.querySelector('dialog[open]')`);await ctx.click('查看资源任务');await ctx.until(`!!document.querySelector('.resource-dialog[open]')`);await ctx.button('关闭资源结果','.resource-dialog');await ctx.until(`!document.querySelector('dialog[open]')`);await ctx.saved();
    const base=await ctx.note(id),bindings=await ctx.rows('SELECT * FROM document_resource_operations WHERE note_id=$1 ORDER BY id',[id]);
    ctx.check('UI imported exact BOM/body-FEFF/CRLF and inserted real managed resources',JSON.parse(base.content_json).source.startsWith('\ufeff')&&JSON.parse(base.content_json).textFormat.bom&&bindings.length===2);
    for(let i=1;i<=44;i++){
      const before=await ctx.note(id);await ctx.append(`  修订 ${i} 🧩 e\u0301`);await ctx.keySave();await ctx.until(`document.querySelector('.statusbar')?.textContent.includes('已保存在本机')`);
      for(let attempt=0;attempt<100&&(await ctx.note(id)).revision===before.revision;attempt++)await ctx.wait(50);
      const after=await ctx.note(id);ctx.check(`real UI edit ${i} creates one monotonic revision`,after.revision===before.revision+1);
    }
    const beforeBrowse=await ctx.note(id),versionCount=(await ctx.rows('SELECT count(*) AS n FROM note_versions WHERE note_id=$1',[id]))[0].n;
    await ctx.evaluate(`window.__historyEditor=${ctx.editor};window.__historySelection=${ctx.editor}.state.selection.toJSON();`);
    await ctx.history();ctx.check('first history page is bounded to 20 metadata items',await ctx.evaluate(`document.querySelectorAll('[data-history-revision]').length===20`));
    await ctx.button('加载下一页历史','.note-history-dialog');await ctx.until(`document.querySelectorAll('[data-history-revision]').length===40`);
    await ctx.button('加载下一页历史','.note-history-dialog');await ctx.until(`document.querySelectorAll('[data-history-revision]').length===${versionCount}`);
    await ctx.historySelect(base.revision);await ctx.button('与当前已保存比较','.note-history-dialog');await ctx.until(`!!document.querySelector('[aria-label="精确源码差异"]')`);const diffText=await ctx.evaluate(`document.querySelector('.history-detail').textContent`);ctx.check('diff explicitly names saved comparison snapshot',diffText.includes('比较对象：当前已保存')&&diffText.includes(String.fromCharCode(92)+'r'+String.fromCharCode(92)+'n'));
    await ctx.button('安全预览','.note-history-dialog');await ctx.until(`!!document.querySelector('.history-preview .markdown-preview-body')`);await ctx.until(`!!document.querySelector('.history-preview .managed-resource-image')`);await ctx.evaluate(`document.querySelector('.history-preview .managed-resource-image').scrollIntoView({block:'center'})`);await ctx.until(`document.querySelector('.history-preview .managed-resource-image img')?.naturalWidth>0`);
    ctx.check('history preview loads authorized original resources and does not execute HTML',await ctx.evaluate(`!document.querySelector('.history-preview script,.history-preview iframe')`));
    await ctx.screenshot('70-history-managed-preview');
    await ctx.button('历史源码','.note-history-dialog');await ctx.until(`!!document.querySelector('[aria-label="历史原始源码"]')`);await ctx.evaluate(`document.querySelector('.history-detail details').open=true`);const notationText=await ctx.evaluate(`document.querySelector('.history-detail').textContent`);ctx.check('history exact notation preserves body FEFF, CRLF and BOM metadata',notationText.includes(String.fromCharCode(92)+'uFEFF')&&notationText.includes('BOM true')&&notationText.includes(String.fromCharCode(92)+'r'+String.fromCharCode(92)+'n'));
    ctx.check('viewing/preview/diff do not write a revision',beforeBrowse.content_json===(await ctx.note(id)).content_json&&(await ctx.note(id)).revision===beforeBrowse.revision);
    ctx.check('history browsing preserves the same editor and exact selection',await ctx.evaluate(`window.__historyEditor===${ctx.editor}&&JSON.stringify(window.__historySelection)===JSON.stringify(${ctx.editor}.state.selection.toJSON())`));
    await ctx.call('Emulation.setDeviceMetricsOverride',{width:760,height:560,deviceScaleFactor:1,mobile:false});await ctx.screenshot('71-history-dark-760x560');
    ctx.check('narrow history dialog has no page or dialog horizontal overflow',await ctx.evaluate(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.note-history-dialog').scrollWidth<=document.querySelector('.note-history-dialog').clientWidth`));
    await ctx.evaluate(`document.documentElement.dataset.theme='light'`);await ctx.screenshot('72-history-light-760x560');await ctx.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});ctx.check('history keyboard focus remains inside dialog',await ctx.evaluate(`document.querySelector('.note-history-dialog').contains(document.activeElement)`));await ctx.call('Emulation.clearDeviceMetricsOverride');
    await ctx.confirmRestore(base.revision);await ctx.saved();const restoredNote=await ctx.note(id);ctx.check('confirmed UI restoration creates a new revision with exact selected body and title',restoredNote.revision===beforeBrowse.revision+1&&isDeepStrictEqual(JSON.parse(restoredNote.content_json),JSON.parse(base.content_json))&&restoredNote.title===base.title);
    const protectedRows=await ctx.rows('SELECT revision FROM note_versions WHERE note_id=$1 AND protected_until IS NOT NULL',[id]);ctx.check('pre/target/result versions have durable protection',protectedRows.some(r=>r.revision===beforeBrowse.revision)&&protectedRows.some(r=>r.revision===base.revision)&&protectedRows.some(r=>r.revision===restoredNote.revision));
    fs.writeFileSync(path.join(ctx.output,'native-draft-fault.txt'),'after-body-commit');
    await ctx.history();await ctx.historySelect(beforeBrowse.revision);await ctx.confirmRestore(beforeBrowse.revision);await ctx.failed();
    const committed=await ctx.note(id);await ctx.append(' 更晚可见草稿 🧩 e\u0301');await ctx.checkpoint();await ctx.failed();
    const originalPending=ctx.journal().find(r=>r.noteId===id&&r.pending?.historyRestore)?.pending;
    await ctx.button('重试','.error-banner');await ctx.wait(250);await ctx.failed();
    const record=ctx.journal().find(r=>r.noteId===id&&r.pending?.historyRestore);
    ctx.check('same-process UI retry of the fixed restore returns no duplicate revision while a newer draft remains visible',(await ctx.note(id)).revision===committed.revision&&record?.pending?.operationId===originalPending?.operationId&&isDeepStrictEqual(record.pending,originalPending));
    ctx.check('lost restore response keeps exact selected intent apart from newer visible draft',committed.revision===restoredNote.revision+1&&record&&record.pending.historyRestore.revision===beforeBrowse.revision&&record.draft.content.source!==record.pending.draft.content.source);
    ctx.expected={id,base,beforeBrowse,restoredNote,committed,record,bindings,managed:fs.readdirSync(ctx.environment.resourceDirectory).map(name=>({name,hex:fs.readFileSync(path.join(ctx.environment.resourceDirectory,name)).toString('hex')}))};
    await ctx.execute('ALTER TABLE note_operations RENAME TO t11_held_operations');fs.writeFileSync(path.join(ctx.output,'native-draft-fault.txt'),'');await ctx.screenshot('73-before-lost-response-kill');

}
