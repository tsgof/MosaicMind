import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

export async function restorePhase(ctx) {

    await ctx.recovery();await ctx.until(`document.querySelector('[data-recovery-session="${ctx.expected.record.sessionId}"]')?.dataset.recoveryState==='unknown'`);
    ctx.check('new process retains unknown result while receipt table is unreadable',await ctx.evaluate(`document.querySelector('.draft-recovery-dialog').textContent.includes('提交结果待确认')`));await ctx.screenshot('74-unknown-after-real-restart');
    await ctx.execute('ALTER TABLE t11_held_operations RENAME TO note_operations');await ctx.rescan();await ctx.until(`document.querySelector('[data-recovery-session="${ctx.expected.record.sessionId}"]')?.dataset.recoveryState==='ready'`);
    ctx.check('restart reconciles original restore receipt without duplicate revision',(await ctx.note(ctx.expected.id)).revision===ctx.expected.committed.revision);
    await ctx.entryButton(ctx.expected.record.sessionId,'恢复为当前草稿');await ctx.restored();await ctx.history();await ctx.historySelect(ctx.expected.committed.revision);await ctx.button('与可见草稿比较','.note-history-dialog');await ctx.until(`!!document.querySelector('[aria-label="精确源码差异"]')`);
    ctx.check('recoveryHold permits history/diff but disables restoring over the draft',await ctx.evaluate(`document.querySelector('.history-detail').textContent.includes('可见草稿')&&[...document.querySelectorAll('.history-detail button')].find(b=>b.textContent==='恢复此版本为新修订…').disabled`));
    await ctx.button('执行一批维护','.note-history-dialog');await ctx.until(`document.querySelector('.note-history-dialog').textContent.includes('本批删除历史')`);await ctx.wait(1000);
    ctx.check('history and maintenance do not auto-save a recoveryHold draft',(await ctx.note(ctx.expected.id)).revision===ctx.expected.committed.revision);
    await ctx.button('返回编辑','.note-history-dialog');await ctx.saveRestored();ctx.expected.savedAfterRecovery=await ctx.note(ctx.expected.id);ctx.check('explicit save preserves the newer visible draft',isDeepStrictEqual(JSON.parse(ctx.expected.savedAfterRecovery.content_json),ctx.expected.record.draft.content));
    // Explicit AGE fixtures only, all bodies/revisions were generated above through real UI.
    await ctx.execute("UPDATE note_versions SET created_at='2026-01-01T01:00:00Z' WHERE note_id=$1",[ctx.expected.id]);await ctx.execute("UPDATE note_operation_acknowledgements SET acknowledged_at='2026-01-01T00:00:00Z'");
    ctx.expected.beforeMaintenance={versions:await ctx.rows('SELECT * FROM note_versions ORDER BY revision'),receipts:await ctx.rows('SELECT * FROM note_operations ORDER BY operation_id'),acks:await ctx.rows('SELECT * FROM note_operation_acknowledgements ORDER BY operation_id'),states:await ctx.rows('SELECT * FROM note_history_state ORDER BY note_id')};
    fs.writeFileSync(path.join(ctx.output,'native-history-fault.txt'),'hold-before-commit');await ctx.history();await ctx.button('执行一批维护','.note-history-dialog');
    for(let i=0;i<150&&!fs.existsSync(path.join(ctx.privateRoot,'history-maintenance-test-ready'));i++)await ctx.wait(100);
    const marker=ctx.readJson(path.join(ctx.privateRoot,'history-maintenance-test-ready'));ctx.check('real native maintenance transaction reached deletes/compaction before forced termination',marker.pid===ctx.pid&&marker.deleted>0&&marker.compacted>0,marker);
    ctx.check('UI truthfully reports native maintenance still in progress',await ctx.evaluate(`document.querySelector('.note-history-dialog').textContent.includes('维护中…')`));await ctx.screenshot('75-uncommitted-maintenance-before-kill');

}
