import fs from 'node:fs';
import path from 'node:path';

/** Caller has verified fresh appId, process identity and synthetic storage. */
export async function verifyVectorFlowDesktop(page,out,check) {
  try { await verifyFlowDesktop(page,out,check); }
  catch(error) { await page.screenshot({path:path.join(out,'desktop-flow-failure.png')});fs.writeFileSync(path.join(out,'desktop-flow-failure.html'),await page.content());throw error; }
}
async function verifyFlowDesktop(page,out,check) {
  const sql=(query,values=[])=>page.evaluate(({query,values})=>window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query,values}),{query,values});
  const [entity]=await sql('SELECT id FROM entities WHERE name=? AND deleted_at IS NULL',['新实体']);
  await page.getByRole('tab',{name:'知识画布',exact:true}).click();
  await page.getByLabel('新知识画布名称',{exact:true}).fill('隔离 SVG 知识画布');
  await page.getByRole('button',{name:'新建知识画布',exact:true}).click();
  const stage=page.locator('.canvas-stage');await stage.locator('.react-flow').waitFor();
  await page.getByLabel('添加知识来源',{exact:true}).selectOption('entity:'+entity.id);
  await page.getByRole('button',{name:'添加来源节点',exact:true}).click();
  const node=stage.locator('.react-flow__node-default');await node.waitFor();
  await page.waitForFunction(()=>document.querySelector('.canvas-stage .react-flow__node-default[data-vector-document][data-vector-frame] .vector-document-paint text'));
  const id=await node.getAttribute('data-id');
  const [record]=await sql('SELECT * FROM canvas_nodes WHERE id=?',[id]);
  check('desktop SVG source node persists with the real native Repository',record?.source_id===entity.id);
  await node.focus();await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'打开选中来源',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.inspector')?.textContent.includes('新实体'));
  check('desktop SVG source selection preserves original focus and domain navigation',await node.evaluate(node=>node.classList.contains('selected')));
  const glyphs=node.locator(':scope > .vector-document-paint'),before=await node.screenshot();
  await glyphs.evaluate(layer=>layer.style.visibility='hidden');
  check('desktop source node glyphs have no HTML fallback',!before.equals(await node.screenshot()) && await node.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)'));
  await glyphs.evaluate(layer=>layer.style.visibility='');
  const bounds=await node.boundingBox();
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+15);await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width/2+70,bounds.y+55,{steps:8});await page.mouse.up();
  await page.waitForFunction(async({id,x,y})=>{
    const rows=await window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT x,y,layout_state FROM canvas_nodes WHERE id=?',values:[id]});
    return rows[0]?.layout_state==='manual' && (Math.abs(rows[0].x-x)>10 || Math.abs(rows[0].y-y)>10);
  },{id,x:record.x,y:record.y});
  check('desktop native drag persists manual coordinates without replacing the source',true);
  await page.screenshot({path:path.join(out,'desktop-flow-before-lock.png')});
  await stage.locator('.react-flow__controls-interactive').click();
  await page.waitForFunction(()=>!document.querySelector('.canvas-stage .react-flow__node.draggable'));
  check('original SVG library control locks native node dragging',!await node.evaluate(node=>node.classList.contains('draggable')));
  await stage.locator('.react-flow__controls-interactive').click();
  await page.screenshot({path:path.join(out,'desktop-flow-svg.png')});
  await page.emulateMedia({forcedColors:'active'});await page.screenshot({path:path.join(out,'desktop-flow-contrast.png')});await page.emulateMedia({forcedColors:'none'});
  await page.getByRole('tab',{name:'文档',exact:true}).click();
}
