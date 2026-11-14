import path from 'node:path';

/** Caller verifies independent app/process/storage identity before any UI write. */
export async function verifyVectorGraphDesktop(page,out,check) {
  await page.getByRole('tab',{name:'知识图谱',exact:true}).click();
  await page.getByRole('button',{name:'创建根实体',exact:true}).click();
  const stage=page.locator('.graph-stage'),graph=stage.locator('.svg-knowledge-graph');
  await graph.locator('[data-node-id]').waitFor();
  const entityId=await graph.locator('[data-node-id]').first().getAttribute('data-node-id');
  await page.waitForFunction(async id=>{
    const rows=await window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT name FROM entities WHERE id=? AND deleted_at IS NULL',values:[id]});
    return rows.length===1 && rows[0].name==='新实体';
  },entityId);
  check('desktop SVG graph root creation persists through the actual native Repository',true);
  check('desktop graph draws SVG with no canvas or foreignObject backend',await stage.locator('canvas,foreignObject').count()===0 && await stage.locator('.svg-graph-backdrop').count()===1);
  check('desktop graph camera and relationship controls remain inside the real panel',await page.locator('.graph-view .explorer-toolbar button').evaluateAll(nodes=>nodes.every(node=>{
    const box=node.getBoundingClientRect(),toolbar=node.closest('.explorer-toolbar').getBoundingClientRect();return box.left>=toolbar.left && box.right<=toolbar.right && box.bottom<=toolbar.bottom;
  })));
  await graph.locator('[data-node-id]').focus();await page.keyboard.press('Enter');
  await page.waitForFunction(id=>document.activeElement?.getAttribute('data-node-id')===id && !document.querySelector('.graph-view .view-loading'),entityId);
  check('desktop SVG graph node retains native keyboard focus',await graph.locator('[data-node-id]').evaluate(node=>document.activeElement===node));
  await page.keyboard.press('Tab');
  const before=await stage.screenshot();
  await graph.locator('.svg-graph-nodes,.svg-graph-edges,.svg-graph-labels').evaluateAll(nodes=>nodes.forEach(node=>{node.style.visibility='hidden';}));
  check('desktop hiding SVG graph removes node pixels without a canvas fallback',!before.equals(await stage.screenshot()));
  await graph.locator('.svg-graph-nodes,.svg-graph-edges,.svg-graph-labels').evaluateAll(nodes=>nodes.forEach(node=>{node.style.visibility='';}));
  await page.screenshot({path:path.join(out,'desktop-graph-svg.png')});
  await page.emulateMedia({forcedColors:'active'});await page.screenshot({path:path.join(out,'desktop-graph-contrast.png')});await page.emulateMedia({forcedColors:'none'});
  await page.getByRole('tab',{name:'文档',exact:true}).click();
}
