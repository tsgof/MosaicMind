import fs from 'node:fs';
import path from 'node:path';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';
import { fileCommand } from './workbench-menu.mjs';

export async function initialPhase(ctx) {

    ctx.check('fresh T10 database has no documents',(await ctx.rows('SELECT id FROM notes')).length===0);
    ctx.check('fresh T10 private journal has no checkpoints',ctx.journal().length===0);
    prepareResourceFixtures(ctx.output);const fixture=ctx.readJson(path.join(ctx.output,'resource-fixtures.json'));
    fs.writeFileSync(path.join(ctx.output,'native-selection.json'),JSON.stringify([fixture.document]));
    const resourceFiles=[fixture.files.find(f=>f.relative.endsWith('.png')),fixture.files.find(f=>f.relative.endsWith('.txt'))];
    fs.writeFileSync(path.join(ctx.output,'native-resource-selection.json'),JSON.stringify(resourceFiles.map(f=>f.filename)));
    await fileCommand(ctx.evaluate,ctx.until,'Markdown 文档…','从磁盘导入');await ctx.until(`!!document.querySelector('.markdown-import-dialog[open]')`);await ctx.button('确认导入','.markdown-import-dialog');await ctx.until(`!!document.querySelector('.markdown-import-results li button')`);
    const id=await ctx.evaluate(`document.querySelector('.markdown-import-results li small:last-of-type').textContent.replace('文档 ID：','')`);
    await ctx.evaluate(`document.querySelector('.markdown-import-results li button').click()`);await ctx.until(`!!document.querySelector('.cm-content')&&!document.querySelector('dialog[open]')`);
    ctx.check('real UI import retains BOM, body FEFF, CRLF and full source',JSON.stringify(JSON.parse((await ctx.note(id)).content_json))===JSON.stringify({format:'markdown',schemaVersion:1,source:fixture.source,textFormat:fixture.textFormat}));
    await ctx.evaluate(`${ctx.editor}.dispatch({selection:{anchor:${ctx.editor}.state.doc.length}})`);
    await ctx.click('插入当前文档资源');await ctx.until(`!!document.querySelector('.resource-dialog[open]')`);await ctx.button('确认准备资源','.resource-dialog');await ctx.until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===2`);
    await ctx.button('插入就绪项到当前光标','.resource-dialog');await ctx.until(`!document.querySelector('dialog[open]')`);await ctx.click('查看资源任务');await ctx.until(`!!document.querySelector('.resource-dialog[open]')`);await ctx.button('关闭资源结果','.resource-dialog');await ctx.until(`!document.querySelector('dialog[open]')`);await ctx.saved();
    const base=await ctx.note(id), bindings=await ctx.rows('SELECT * FROM document_resource_operations WHERE note_id=$1 ORDER BY id',[id]);
    ctx.check('real UI resource insertion created two legal mappings and saved references',bindings.length===2&&bindings.every(b=>JSON.parse(base.content_json).source.includes('mosaicmind-resource:'+b.id)));
    fs.writeFileSync(path.join(ctx.output,'native-draft-fault.txt'),'after-body-commit');
    const firstSuffix=' 正文已提交但响应丢失 🧩';await ctx.append(firstSuffix);await ctx.failed();
    const committed=await ctx.note(id);ctx.check('injected acknowledgement loss occurs after real SQLite commit',committed.revision===base.revision+1);
    const secondSuffix=' 更晚可见草稿 e\u0301';await ctx.append(secondSuffix);await ctx.checkpoint();await ctx.failed();
    const record=ctx.journal().find(r=>r.noteId===id);
    ctx.check('durable record separates older fixed intent and latest visible draft',record.pending&&record.pending.draft.content.source===JSON.parse(committed.content_json).source&&record.draft.content.source===JSON.parse(base.content_json).source+firstSuffix+secondSuffix&&record.localVersion>record.pending.version);
    ctx.check('retry under lost-response fault did not add duplicate revision',(await ctx.note(id)).revision===committed.revision);
    ctx.expected={originalId:id,base,committed,record,latest:record.draft,bindings,resourceFiles,assets:await ctx.rows('SELECT * FROM asset_records ORDER BY id'),managed:fs.readdirSync(path.join(ctx.privateRoot,'assets')).map(name=>({name,hex:fs.readFileSync(path.join(ctx.privateRoot,'assets',name)).toString('hex')}))};
    // Explicit read-unavailability fixture, after UI-created data. No service/SQL body seeds.
    await ctx.execute('ALTER TABLE note_operations RENAME TO t10_held_operations');
    fs.writeFileSync(path.join(ctx.output,'native-draft-fault.txt'),'');await ctx.screenshot('60-before-first-force-kill');

}
