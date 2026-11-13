import path from 'node:path';
import fs from 'node:fs';

export const documentFixtureSource = `
import { VectorDocument } from '/src/ui/VectorDocument';
window.mountVectorDocuments = () => {
  const host=document.createElement('div');host.id='vector-document-fixture';
  host.style.cssText='position:fixed;inset:20px;z-index:10002;background:var(--bg);padding:15px;overflow:auto';
  document.body.append(host);
  const source=Array.from({length:12000},(_,i)=>String(i).padStart(5,'0')+' Source 中文证据 **bold** 😀 exact CRLF \\r\\n and whitespace '+ 'long text '.repeat(4)).join('\\n');
  window.vectorDocumentSource=source;
  const root=createRoot(host);
  root.render(<><VectorDocument tabIndex={0} aria-label="长源码验证" style={{height:330,overflow:'auto',whiteSpace:'pre-wrap',fontFamily:'Consolas, monospace',fontSize:15,lineHeight:'25px',padding:12,margin:0,color:'var(--text)'}}>{source}</VectorDocument>
    <VectorDocument aria-label="证据标记验证" style={{whiteSpace:'pre-wrap',color:'var(--text)'}}>原始证据<mark tabIndex={-1}>重要定位范围</mark>结束\n第二行 literal &lt;html&gt;</VectorDocument>
    <VectorDocument aria-label="制表符验证" style={{whiteSpace:'pre',tabSize:8,fontFamily:'Consolas, monospace',fontSize:15}}>{'a\\tb\\t中文'}</VectorDocument></>);
  window.unmountVectorDocuments=()=>{root.unmount();host.remove();delete window.vectorDocumentSource;};
};
`;

export async function verifyVectorDocuments(page, out, check) {
  await page.evaluate(() => window.mountVectorDocuments());
  const root = page.getByLabel('长源码验证', {exact:true});
  await page.waitForFunction(() => document.querySelector('[aria-label="长源码验证"]')?.dataset.vectorDocument === 'true');
  const lines = root.locator('.vector-document-paint text');
  check('long source retains its complete exact DOM text with bounded visible SVG lines', await root.evaluate(node => [...node.children].filter(child=>child.tagName==='SPAN').map(child=>child.textContent).join('') === window.vectorDocumentSource && window.vectorDocumentSource.length > 1000000) && await lines.count() < 100 && await lines.count() > 5);
  check('source SVG has real visible glyph geometry and transparent HTML text', await lines.first().evaluate(node => node.getBBox().width > 100) && await root.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)'));
  check('long source SVG does not introduce horizontal overflow', await root.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  if (process.argv.includes('--document-negative-control')) await root.locator('svg').evaluate(node => {node.style.visibility='hidden';});
  const before = await root.screenshot();
  await root.locator('svg').evaluate(node => {node.style.visibility='hidden';});
  check('long source SVG changes pixels without HTML glyph fallback', !before.equals(await root.screenshot()));
  await root.locator('svg').evaluate(node => {node.style.visibility='';});
  await root.focus();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const topLines=await lines.allTextContents();
  await page.keyboard.press('Control+End');
  await root.evaluate(node => {node.scrollTop=node.scrollHeight;});
  await page.waitForFunction(() => document.querySelector('[aria-label="长源码验证"] svg')?.textContent.includes('11999 Source'));
  check('source scroll paints the actual final line without rendering the whole document', (await lines.allTextContents()).join('').includes('11999 Source') && !(await lines.allTextContents()).join('').includes(topLines[0]) && await lines.count()<100);
  // The same original DOM range remains the copy authority, not SVG text.
  check('source selection preserves exact native Unicode and whitespace', await root.evaluate(node => {
    const text=node.firstChild.firstChild, range=document.createRange();range.setStart(text,4);range.setEnd(text,130);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    return selection.toString()===window.vectorDocumentSource.slice(4,130);
  }));
  check('native copy across source layout blocks preserves every byte of the selected text',await root.evaluate(node=>{
    const blocks=node.querySelectorAll('[data-vector-block]'), range=document.createRange();
    range.setStart(blocks[0].firstChild,4);range.setEnd(blocks[1].firstChild,130);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    return selection.toString()===window.vectorDocumentSource.slice(4,blocks[0].textContent.length+130);
  }));
  await root.evaluate(node => {getSelection().removeAllRanges();node.scrollTop=0;document.querySelector('#vector-document-fixture').scrollTop=0;});
  await root.focus();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await root.press('Control+Home');
  await root.evaluate(node=>{node.scrollTop=0;node.parentElement.scrollTop=0;});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  fs.writeFileSync(path.join(out,'document-top-debug.json'),JSON.stringify(await root.evaluate(node=>({scroll:node.scrollTop,parentScroll:node.parentElement.scrollTop,svg:node.querySelector('svg').outerHTML,box:node.getBoundingClientRect().toJSON()}))));
  await page.waitForFunction(() => document.querySelector('[aria-label="长源码验证"] svg')?.textContent.startsWith('00000 Source'));
  await page.screenshot({path:path.join(out,'document-source-long.png')});
  const timings = await root.evaluate(async node => {
    const samples=[];
    for(let i=1;i<=12;i++) {
      const start=performance.now();node.scrollTop=node.scrollHeight*i/13;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      samples.push(performance.now()-start);
    }
    node.scrollTop=0;return samples;
  });
  fs.writeFileSync(path.join(out,'document-scroll-timings.json'),JSON.stringify(timings));
  check('1MiB native long source scroll and SVG repaint stay within 200ms', timings.every(ms=>ms<=200));
  const mark=page.getByLabel('证据标记验证',{exact:true}).locator('mark');
  await mark.focus();
  check('original evidence mark and focus target survive SVG rendering', await mark.evaluate(node=>document.activeElement===node && node.firstChild.data==='重要定位范围'));
  check('source tabs preserve native glyph alignment',await page.getByLabel('制表符验证',{exact:true}).evaluate(node=>{
    const range=document.createRange();range.setStart(node.firstChild,2);range.setEnd(node.firstChild,3);
    const native=range.getBoundingClientRect();const text=[...node.querySelectorAll('svg text')].find(text=>text.textContent.includes('b'));
    if(!text) return false;
    const point=text.getStartPositionOfChar(text.textContent.indexOf('b')).matrixTransform(text.getScreenCTM());
    return Math.abs(point.x-native.left)<1;
  }));
  await page.emulateMedia({forcedColors:'active'});
  check('high contrast source glyphs use a real system color', await lines.first().evaluate(node => getComputedStyle(node).fill !== 'rgba(0, 0, 0, 0)'));
  await page.screenshot({path:path.join(out,'document-source-contrast.png')});
  await page.emulateMedia({forcedColors:'none'});
  await page.setViewportSize({width:700,height:900});
  await page.evaluate(()=>{document.documentElement.style.zoom='1.5';});
  await page.waitForTimeout(100);
  await page.screenshot({path:path.join(out,'document-source-narrow.png')});
  fs.writeFileSync(path.join(out,'document-narrow-geometry.json'),JSON.stringify(await root.evaluate(node=>({width:node.clientWidth,scrollWidth:node.scrollWidth,offsetWidth:node.offsetWidth,box:node.getBoundingClientRect().toJSON(),svg:node.querySelector('svg').outerHTML.slice(0,300)}))));
  check('zoomed source SVG adds no horizontal overflow',await root.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
  check('zoomed narrow long source renders only visible lines', await lines.count()>5 && await lines.count()<100 && await lines.filter({hasText:'Source'}).first().evaluate(node=>node.getBBox().width>30));
  await page.evaluate(()=>{document.documentElement.style.zoom='';window.unmountVectorDocuments();});
  check('long copy disposer removes its SVG and observers with the original view', await page.locator('#vector-document-fixture').count()===0);
  await page.setViewportSize({width:1440,height:950});
}
