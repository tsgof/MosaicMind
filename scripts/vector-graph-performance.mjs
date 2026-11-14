import fs from 'node:fs';
import path from 'node:path';

export async function verifyVectorGraphPerformance(page,out,check) {
  const started=Date.now();
  await page.evaluate(()=>window.vectorGraph.grow(200));
  const host=page.locator('#vector-graph-fixture'),graph=host.locator('.svg-knowledge-graph');
  let pages=0;
  while(await host.getByRole('button',{name:'继续加载邻近关系',exact:true}).count()) {
    await host.getByRole('button',{name:'继续加载邻近关系',exact:true}).click();
    await page.waitForFunction(()=>!window.vectorGraph.store.getState().loading);
    pages++;
  }
  await page.waitForFunction(()=>document.querySelectorAll('#vector-graph-fixture .svg-graph-node').length===200);
  check('SVG graph pagination retains all 200 Repository entities and 199 relationships',await page.evaluate(()=>{const s=window.vectorGraph.store.getState();return s.neighborhood.entities.length===200 && s.neighborhood.relations.length===199;}) && pages>0);
  const seedAndLoadMs=Date.now()-started,bounds=await graph.boundingBox();
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.down();
  await graph.evaluate(node=>{
    window.vectorGraph.samples=[];
    window.vectorGraph.sample=()=>{const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.vectorGraph.samples.push(performance.now()-start)));};
    node.addEventListener('pointermove',window.vectorGraph.sample,true);
  });
  for(let i=1;i<=12;i++) {
    await page.mouse.move(bounds.x+bounds.width/2+i*2,bounds.y+bounds.height/2+i);
    await page.waitForFunction(count=>window.vectorGraph.samples.length>=count,i);
  }
  await page.mouse.up();
  const samples=await graph.evaluate(node=>{node.removeEventListener('pointermove',window.vectorGraph.sample,true);return window.vectorGraph.samples;});
  const p95=[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
  fs.writeFileSync(path.join(out,'graph-performance.json'),JSON.stringify({entities:200,relations:199,pages,seedAndLoadMs,samples,p95,svgNodes:await graph.locator('.svg-graph-node').count(),svgEdges:await graph.locator('.svg-graph-edge').count()},null,2));
  check('large SVG graph camera samples finish without losing domain entities',samples.length===12 && await page.evaluate(()=>window.vectorGraph.store.getState().neighborhood.entities.length===200));
  check('200 entity SVG camera input to second rAF p95 stays within 50ms',p95<=50);
  check('dense SVG graph labels keep actual glyph rectangles separate',await graph.locator('text').evaluateAll(nodes=>{
    const boxes=nodes.filter(node=>getComputedStyle(node).display!=='none' && getComputedStyle(node).visibility==='visible').map(node=>node.getBoundingClientRect());
    return boxes.length>0 && boxes.every((a,i)=>boxes.slice(i+1).every(b=>a.right<=b.left || a.left>=b.right || a.bottom<=b.top || a.top>=b.bottom));
  }));
  await page.screenshot({path:path.join(out,'graph-svg-200.png')});
}
