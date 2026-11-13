
export async function retryPhase(ctx) {

    await ctx.recovery();await ctx.until(`document.querySelector('[data-recovery-session="${ctx.expected.record.sessionId}"]')?.dataset.recoveryState==='unknown'`);
    ctx.check('fresh process keeps unreadable original receipt uncertain',await ctx.evaluate(`(()=>{const e=document.querySelector('[data-recovery-session="${ctx.expected.record.sessionId}"]');return e.textContent.includes('待确认')&&![...e.querySelectorAll('button')].some(b=>b.textContent.startsWith('恢复')||b.textContent.startsWith('核实并重试'));})()`));
    ctx.check('original committed receipt remains exactly once in physical held table',(await ctx.rows('SELECT operation_id FROM t10_held_operations WHERE operation_id=$1',[ctx.expected.record.pending.operationId])).length===1);
    await ctx.screenshot('61-unknown-receipt-after-crash');await ctx.execute('ALTER TABLE t10_held_operations RENAME TO note_operations');await ctx.rescan();
    await ctx.until(`document.querySelector('[data-recovery-session="${ctx.expected.record.sessionId}"]')?.dataset.recoveryState==='ready'`);
    ctx.check('startup reconciliation did not repeat the committed revision',(await ctx.note(ctx.expected.originalId)).revision===ctx.expected.committed.revision);
    await ctx.entryButton(ctx.expected.record.sessionId,'查看检查点正文');ctx.check('recovery preview shows complete latest draft',await ctx.evaluate(`document.querySelector('.recovery-source').textContent`)===ctx.expected.latest.content.source);
    await ctx.entryButton(ctx.expected.record.sessionId,'恢复为当前草稿');await ctx.restored();
    ctx.check('real UI restores latest source to editor',await ctx.evaluate(ctx.visible)===ctx.normalize(ctx.expected.latest.content.source));await ctx.wait(1300);
    ctx.check('restored draft remains unsaved until explicit UI action',(await ctx.note(ctx.expected.originalId)).revision===ctx.expected.committed.revision);
    ctx.check('restored draft status never promises automatic body saving',await ctx.evaluate(`!document.querySelector('.statusbar').textContent.includes('等待自动保存')&&document.querySelector('.statusbar').textContent.includes('恢复草稿尚未保存')`));
    await ctx.screenshot('62-current-draft-hold');
    await ctx.call('Emulation.setDeviceMetricsOverride',{width:760,height:560,deviceScaleFactor:1,mobile:false});
    ctx.check('760x560 recovery controls fit in the viewport',await ctx.evaluate(`(()=>{const buttons=[...document.querySelectorAll('.draft-recovery-control button')];return document.documentElement.scrollWidth<=innerWidth&&buttons.every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;});})()`));
    await ctx.screenshot('62-current-draft-hold-760x560');await ctx.call('Emulation.clearDeviceMetricsOverride');await ctx.saveRestored();
    ctx.check('explicit recovered save adds exactly one new revision',(await ctx.note(ctx.expected.originalId)).revision===ctx.expected.committed.revision+1&&(await ctx.rows('SELECT operation_id FROM note_operations WHERE operation_id=$1',[ctx.expected.record.pending.operationId])).length===1);
    await ctx.execute(`CREATE TRIGGER t10_conflict_failure BEFORE UPDATE ON notes WHEN OLD.id='${ctx.expected.originalId}' BEGIN SELECT RAISE(ABORT,'t10_conflict_failure'); END`);
    await ctx.append(' 冲突前的恢复草稿');await ctx.failed();await ctx.checkpoint();ctx.expected.conflictRecord=ctx.journal().find(r=>r.noteId===ctx.expected.originalId);
    await ctx.execute('DROP TRIGGER t10_conflict_failure');
    const prior=await ctx.note(ctx.expected.originalId), external={...JSON.parse(prior.content_json),source:'\ufeff# 外部较新版本\r\n'};
    await ctx.execute('UPDATE notes SET content_json=$1,plain_text=$2,title=$3,revision=revision+1 WHERE id=$4',[JSON.stringify(external),external.source,'外部较新版本',ctx.expected.originalId]);
    ctx.expected.external=await ctx.note(ctx.expected.originalId);await ctx.screenshot('63-before-conflict-force-kill');

}
