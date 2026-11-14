import path from 'node:path';

/** Caller has already verified app/process/storage identity. UI writes only. */
export async function verifyVectorDatesDesktop(page,out,check) {
  await page.getByRole('tab',{name:'时间线',exact:true}).click();
  check('desktop timeline filter reserves readable width for the complete ISO date',await page.getByLabel('开始日期',{exact:true}).evaluate(node=>node.clientWidth>=110 && node.getBoundingClientRect().right<=node.closest('.timeline-toolbar').getBoundingClientRect().right));
  await page.getByRole('button',{name:'创建时间线事件',exact:true}).click();
  await page.getByLabel('事件名称',{exact:true}).fill('隔离 SVG 日期事件');
  const date=page.getByLabel('新事件日期',{exact:true});
  await date.fill('2024-02-29');
  await date.press('Home');await date.press('ArrowUp');
  await page.waitForFunction(()=>document.querySelector('[aria-label="新事件日期"]').value==='2025-02-28');
  check('desktop date segment stepping preserves Gregorian leap-day validity',await date.evaluate(node=>node.validity.valid && node.selectionEnd>node.selectionStart));
  await page.waitForFunction(()=>document.querySelector('[aria-label="新事件日期"]').parentElement.querySelector('.vector-field-selected-text'));
  const paint=date.locator('..').locator('.vector-field-paint'),before=await date.locator('..').screenshot();
  await paint.evaluate(node=>{node.style.visibility='hidden';});
  check('desktop active date glyphs and selection have no native drawing fallback',!before.equals(await date.locator('..').screenshot()) && await date.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)'));
  await paint.evaluate(node=>{node.style.visibility='';});
  await date.fill('2026-11-13');
  const sources=page.getByLabel('事件关联来源',{exact:true});
  await sources.locator('option').filter({hasText:'隔离 SVG 正文'}).waitFor({state:'attached'});
  await sources.selectOption({label:'隔离 SVG 正文 · 笔记'});
  await page.locator('.timeline-create-form button[type=submit]').click();
  const savedDate=page.getByLabel('隔离 SVG 日期事件日期',{exact:true});await savedDate.waitFor();
  const persisted=async expected=>{
    await page.waitForFunction(async day=>{
      const rows=await window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT occurred_at FROM timeline_events WHERE title=? AND deleted_at IS NULL',values:['隔离 SVG 日期事件']});
      return rows.length===1 && rows[0].occurred_at.startsWith(day) && document.querySelector('[aria-label="隔离 SVG 日期事件日期"]')?.value===day
        && !document.querySelector('[aria-label="隔离 SVG 日期事件日期"]').disabled;
    },expected);
  };
  await persisted('2026-11-13');
  await savedDate.fill('2026-11-14');await page.getByRole('button',{name:'保存日期',exact:true}).click();await persisted('2026-11-14');
  await page.getByRole('button',{name:'撤销日期调整',exact:true}).click();await persisted('2026-11-13');
  await page.getByRole('button',{name:'重做日期调整',exact:true}).click();await persisted('2026-11-14');
  check('desktop SVG date create/save/undo/redo use real native transactions and history',true);
  await savedDate.fill('2026--14');
  await page.waitForFunction(()=>{
    const input=document.querySelector('[aria-label="隔离 SVG 日期事件日期"]');
    const save=[...document.querySelectorAll('button')].find(node=>node.textContent.trim()==='保存日期');
    return input?.value==='2026--14' && !input.validity.valid && save?.disabled;
  });
  const partial=await savedDate.evaluate(input=>({value:input.value,valid:input.validity.valid,disabled:input.disabled,save:[...document.querySelectorAll('button')].find(node=>node.textContent.trim()==='保存日期')?.disabled,loading:!!document.querySelector('.timeline-view .view-loading')}));
  console.log('partial-date-state',JSON.stringify(partial));
  await page.screenshot({path:path.join(out,'desktop-date-partial.png')});
  check('desktop partial date remains visible and cannot submit',partial.value==='2026--14' && !partial.valid && partial.save);
  await page.getByRole('button',{name:'取消',exact:true}).click();
  await page.screenshot({path:path.join(out,'desktop-timeline-svg.png')});
  await page.getByRole('button',{name:'隔离 SVG 日期事件日期：打开日历',exact:true}).click();
  await page.screenshot({path:path.join(out,'desktop-date-calendar.png')});await page.keyboard.press('Escape');
  check('desktop system calendar cancel preserves the application date',await savedDate.inputValue()==='2026-11-14');
  await page.getByRole('tab',{name:'文档',exact:true}).click();
}
