import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
const fixture='::: cols\n现状：线下提交申请。\n::\n改进：在工作台提交。\n::\n结果：减少重复录入。\n:::';
const result=await runCherryUpstream({feature:'body-columns',fixture,init:{engine:{syntax:{panel:{enableAlign:true,enableCols:true}}},toolbars:{toolbar:['align']}},withBrowser:withCherryTestBrowser,async exercise({page,address,screenshot,observations}){
  async function measure(){const layout=page.locator('.cherry-previewer .cherry-panel-cols').first();await layout.waitFor();return layout.evaluate(el=>{const b=el.getBoundingClientRect();return {width:b.width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,cols:[...el.querySelectorAll(':scope > .cherry-panel--col')].map(c=>{const {left,top,width}=c.getBoundingClientRect();return {left,top,width}})}})}
  for(const c of [{width:1320,mode:'previewOnly'},{width:1040,mode:'edit%26preview'},{width:520,mode:'previewOnly'}]){
    await page.setViewportSize({width:c.width,height:680});await page.goto(`${address}?mode=${c.mode}`);const m=await measure();assert.equal(m.cols.length,3);if(c.width<=640){assert.equal(m.cols[0].left,m.cols[1].left);assert.ok(m.cols[0].top<m.cols[1].top)}else{assert.equal(m.cols[0].top,m.cols[1].top);assert.ok(m.cols[0].left<m.cols[1].left)}
    await screenshot(`${c.width}-layout`);observations.push({viewport:c.width,...c,...m});
  }
  await page.setViewportSize({width:1040,height:680});await page.goto(address);
  await page.evaluate(()=>window.cherry.setValue(''));
  const trigger=page.locator('.cherry-toolbar .cherry-toolbar-button').first();await trigger.click();const item=page.getByText('多列排版',{exact:true});if(!await item.isVisible())await trigger.hover();await item.waitFor();await screenshot('toolbar-menu');await item.click();
  const source=await page.evaluate(()=>window.cherry.getValue());assert.match(source,/::: cols[^\n]*\n第一列\n::\n第二列\n:::/u);assert.equal((await measure()).cols.length,2);await screenshot('toolbar-inserted');observations.push({source});
}});console.log(JSON.stringify(result,null,2));

