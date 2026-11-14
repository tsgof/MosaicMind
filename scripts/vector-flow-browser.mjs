import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';

export async function verifyVectorFlow(page,out,check) {
  try { await verifyFlow(page,out,check); }
  catch(error) {
    await page.screenshot({path:path.join(out,'flow-failure.png')});
    fs.writeFileSync(path.join(out,'flow-failure.html'),await page.content());
    throw error;
  }
}
async function verifyFlow(page,out,check) {
  await page.evaluate(async()=>{await window.mountVectorGraph();window.showVectorCanvas();});
  const host=page.locator('#vector-graph-fixture'),stage=host.locator('.canvas-stage');
  await page.getByLabel('新知识画布名称',{exact:true}).fill('SVG canvas synthetic');
  await page.getByRole('button',{name:'新建知识画布',exact:true}).click();
  await host.locator('.react-flow').waitFor();
  const source=page.getByLabel('添加知识来源',{exact:true});
  const add=page.getByRole('button',{name:'添加来源节点',exact:true});
  const sourceIds=await page.evaluate(()=>[window.vectorGraph.root.id,...window.vectorGraph.children.slice(0,2).map(item=>item.id)]);
  for (let index=1;index<=3;index++) {
    await source.selectOption('entity:'+sourceIds[index-1]);await add.click();
    await page.waitForFunction(count=>document.querySelectorAll('#vector-graph-fixture .react-flow__node-default').length===count,index);
  }
  const nodes=host.locator('.react-flow__node-default');
  await page.waitForFunction(()=>[...document.querySelectorAll('#vector-graph-fixture .react-flow__node-default')].every(node=>node.dataset.vectorDocument==='true' && node.dataset.vectorFrame==='true' && node.querySelector('.vector-document-paint text')));
  check('ReactFlow uses SVG glyphs and frames on the original source nodes',await nodes.evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)' && getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)' && getComputedStyle(node).borderTopColor==='rgba(0, 0, 0, 0)')));
  check('ReactFlow handles and original controls have SVG chrome',await host.locator('.react-flow__handle[data-vector-frame]').count()===6 && await host.locator('.react-flow__controls-button[data-vector-frame]').count()===4);
  check('every adapted library surface disables its original CSS paint',await host.locator('.vector-flow-chrome').evaluateAll(nodes=>nodes.every(node=>{const css=getComputedStyle(node);return css.backgroundColor==='rgba(0, 0, 0, 0)' && css.borderTopColor==='rgba(0, 0, 0, 0)' && css.boxShadow==='none';})));

  const canvas=await page.evaluate(async()=>{
    const {repository,project}=window.vectorGraph;const canvas=(await repository.listCanvases(project.id))[0];
    const nodes=await repository.listCanvasNodes(canvas.id);return{...canvas,nodes};
  });
  check('source nodes persist through the original Canvas Repository transactions',canvas.name==='SVG canvas synthetic' && canvas.nodes.length===3);
  check('a native library class rewrite cannot flash HTML CSS paint',await nodes.first().evaluate((node,negative)=>{
    node.classList.remove('vector-box','vector-flow-chrome');
    if(negative)node.removeAttribute('data-vector-flow-chrome');
    const css=getComputedStyle(node);return css.backgroundColor==='rgba(0, 0, 0, 0)' && css.borderTopColor==='rgba(0, 0, 0, 0)' && css.boxShadow==='none';
  },process.argv.includes('--flow-native-fallback-negative-control')));

  await page.getByLabel('连接起点',{exact:true}).selectOption(canvas.nodes[0].id);
  await page.getByLabel('连接终点',{exact:true}).selectOption(canvas.nodes[1].id);
  await page.getByRole('button',{name:'创建连接',exact:true}).click();
  await host.locator('.react-flow__edge').waitFor();
  check('original connection handler persists the SVG edge',await page.evaluate(async id=>(await window.vectorGraph.repository.listCanvasEdges(id)).length===1,canvas.id));
  await host.locator('.react-flow__controls-fitview').click();
  const from=await nodes.first().locator('.source').boundingBox(),to=await nodes.last().locator('.target').boundingBox();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
  await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:10});await page.mouse.up();
  await page.waitForFunction(async id=>(await window.vectorGraph.repository.listCanvasEdges(id)).length===2,canvas.id);
  check('native SVG handle drag invokes the original connection transaction',true);
  const node=nodes.first();await node.focus();
  const id=await node.getAttribute('data-id');
  check('original SVG source node remains keyboard focusable',await node.evaluate(node=>document.activeElement===node));
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#vector-graph-fixture .react-flow__node.selected'));
  await page.getByRole('button',{name:'打开选中来源',exact:true}).click();
  await page.waitForFunction(()=>!!window.vectorGraph.selectedEntity);
  check('SVG source node opens the real domain selection callback',await page.evaluate(()=>!!window.vectorGraph.selectedEntity));
  await node.blur();
  const dragged=nodes.last(),dragId=await dragged.getAttribute('data-id');
  const original=canvas.nodes.find(node=>node.id===dragId),bounds=await dragged.boundingBox();
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+18);await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width/2+65,bounds.y+55,{steps:8});await page.mouse.up();
  await page.waitForFunction(async({id,canvasId,x,y})=>{
    const node=(await window.vectorGraph.repository.listCanvasNodes(canvasId)).find(node=>node.id===id);
    return node && (Math.abs(node.x-x)>10 || Math.abs(node.y-y)>10) && node.layoutState==='manual';
  },{id:dragId,canvasId:canvas.id,x:original.x,y:original.y});
  check('native pointer drag persists the original node and manual layout state',true);
  await host.locator('.react-flow__controls-interactive').click();
  await page.waitForFunction(()=>!document.querySelector('#vector-graph-fixture .react-flow__node.draggable'));
  check('original SVG library lock control disables node dragging',await nodes.evaluateAll(nodes=>nodes.every(node=>!node.classList.contains('draggable'))));
  await host.locator('.react-flow__controls-interactive').click();

  await host.locator('.react-flow__controls-zoomin').click();
  await host.locator('.react-flow__controls-zoomout').click();
  await host.locator('.react-flow__controls-fitview').click();
  const negative=async(selector,label,flag)=>{
    const layers=stage.locator(selector);await layers.first().waitFor({state:'attached'});
    if(process.argv.includes(flag))await layers.evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility='hidden'));
    const before=await stage.screenshot();
    await layers.evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility='hidden'));
    check(label,!before.equals(await stage.screenshot()));
    await layers.evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility=''));
  };
  await page.waitForFunction(()=>[...document.querySelectorAll('#vector-graph-fixture .react-flow__node-default')].every(node=>node.classList.contains('vector-flow-chrome') && getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)'));
  check('selection drag and lock updates cannot restore native node surfaces',await nodes.evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)' && getComputedStyle(node).borderTopColor==='rgba(0, 0, 0, 0)' && getComputedStyle(node).boxShadow==='none')));
  await negative('.react-flow__node-default > .vector-document-paint','hidden SVG source glyphs have no HTML fallback','--flow-glyph-negative-control');
  await negative('.vector-flow-chrome > :is(.vector-box-frame,.vector-box-css-surface,.vector-button-frame,.vector-button-css-surface)','hidden ReactFlow SVG surfaces have no CSS fallback','--flow-frame-negative-control');
  const box=await nodes.evaluateAll(nodes=>{const boxes=nodes.map(node=>node.getBoundingClientRect());return{left:Math.min(...boxes.map(box=>box.left))-10,top:Math.min(...boxes.map(box=>box.top))-10,right:Math.max(...boxes.map(box=>box.right))+10,bottom:Math.max(...boxes.map(box=>box.bottom))+10};});
  await page.mouse.move(box.left,box.top);await page.mouse.down();await page.mouse.move(box.right,box.bottom,{steps:8});
  const selection=stage.locator('.react-flow__selection');await selection.waitFor();
  await page.waitForFunction(()=>document.querySelector('#vector-graph-fixture .react-flow__selection[data-vector-frame]'));
  check('native marquee draws its selection border and fill with SVG',await selection.evaluate(node=>getComputedStyle(node).borderTopColor==='rgba(0, 0, 0, 0)' && getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)'));
  const selectionBefore=await selection.screenshot();await selection.locator('svg').evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility='hidden'));
  check('marquee SVG paint has no visible CSS fallback',!selectionBefore.equals(await selection.screenshot()));
  await selection.locator('svg').evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility=''));await page.mouse.up();
  await page.waitForFunction(()=>document.querySelectorAll('#vector-graph-fixture .react-flow__node.selected').length===3);
  check('original native box selection retains all three stable source IDs',true);
  await page.screenshot({path:path.join(out,'flow-svg-canvas.png')});
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  await page.emulateMedia({forcedColors:'active'});
  await page.waitForFunction(()=>{
    const probe=document.createElement('span');document.body.append(probe);probe.style.color='CanvasText';const text=getComputedStyle(probe).color;probe.style.color='ButtonFace';const button=getComputedStyle(probe).color;probe.style.color='Field';const field=getComputedStyle(probe).color;probe.remove();
    return [...document.querySelectorAll('#vector-graph-fixture .react-flow__edge-path')].every(node=>getComputedStyle(node).stroke===text)
      && [...document.querySelectorAll('#vector-graph-fixture .react-flow__controls-button .vector-button-css-surface > rect')].every(node=>getComputedStyle(node).fill===button)
      && [...document.querySelectorAll('#vector-graph-fixture .vector-select-surface rect')].every(node=>getComputedStyle(node).fill===field);
  });
  check('dark theme plus forced colors draws edges controls and select surfaces with system colors',true);
  const contrastBefore=await stage.screenshot(),contrastGlyphs=nodes.locator(':scope > .vector-document-paint');
  await contrastGlyphs.evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility='hidden'));
  check('high contrast selection overlay preserves visible SVG source glyphs',!contrastBefore.equals(await stage.screenshot()));
  await contrastGlyphs.evaluateAll(nodes=>nodes.forEach(node=>node.style.visibility=''));

  await page.screenshot({path:path.join(out,'flow-svg-contrast.png')});await page.emulateMedia({forcedColors:'none'});
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  await page.setViewportSize({width:800,height:900});await page.evaluate(()=>document.documentElement.style.zoom='1.5');
  await host.locator('.react-flow__controls-fitview').click();
  await page.waitForFunction(()=>document.querySelector('#vector-graph-fixture .react-flow__node-default .vector-document-paint text'));
  check('SVG node labels remain scaled within their native node bounds',await nodes.evaluateAll(nodes=>nodes.every(node=>{
    const box=node.getBoundingClientRect();return [...node.querySelectorAll('.vector-document-paint text')].every(text=>{const glyph=text.getBoundingClientRect();return glyph.left>=box.left-1 && glyph.right<=box.right+1;});
  })));
  check('narrow zoomed canvas toolbar retains all its controls',await host.locator('.canvas-toolbar button').evaluateAll(nodes=>nodes.every(node=>{const box=node.getBoundingClientRect(),toolbar=node.closest('.canvas-toolbar').getBoundingClientRect();return box.left>=toolbar.left && box.right<=toolbar.right && box.bottom<=toolbar.bottom;})));
  await page.screenshot({path:path.join(out,'flow-svg-narrow.png')});
  assert.ok(id);
  await page.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.style.zoom='';window.unmountVectorGraph();});
  await page.setViewportSize({width:1440,height:950});
}
