import path from 'node:path';
import fs from 'node:fs';
import { verifyVectorComposition } from './vector-composition-browser.mjs';
import { verifyVectorEditorGeometry } from './vector-editor-geometry-browser.mjs';

export async function setupVectorEditor(page, out, check) {
  await page.getByRole('button',{name:'新建笔记',exact:true}).last().click();
  await page.getByRole('textbox',{name:'笔记标题',exact:true}).fill('SVG 编辑正文验证');
  await page.locator('.cm-content').focus();await page.keyboard.insertText('SVG 回归正文');
  if(process.argv.includes('--editor-baseline')) await benchmarkNativeEditor(page,out,check,false);
  else await verifyVectorEditor(page,out,check);
}

export async function verifyVectorEditor(page, out, check) {
  const source=page.locator('.markdown-source');
  const editor=source.locator('.cm-content');
  const paint=source.locator('.cm-editor > .vector-document-paint');
  await page.waitForFunction(()=>document.querySelector('.markdown-source .cm-editor > .vector-document-paint')?.textContent.includes('SVG 回归正文'));
  await editor.evaluate(node=>{window.vectorEditorWitness=node;});
  check('standard Markdown paints native document glyphs in SVG while preserving EditorView DOM',await editor.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)' && node===window.vectorEditorWitness) && (await paint.textContent()).includes('SVG 回归正文'));
  await editor.blur();
  if(process.argv.includes('--editor-negative-control')) await paint.evaluate(node=>{node.style.visibility='hidden';});
  const before=await source.screenshot();
  await paint.evaluate(node=>{node.style.visibility='hidden';});
  check('editable Markdown SVG changes pixels without native HTML glyph fallback',!before.equals(await source.screenshot()));
  await paint.evaluate(node=>{node.style.visibility='';});
  await editor.focus();
  await page.keyboard.press('Control+a');
  const content='原文保留\tSVG source '+ '可见长行 native geometry '.repeat(8)+'\n第二行 **强调** 😀';
  await page.keyboard.insertText(content);
  await page.waitForFunction(expected=>window.vectorAcceptance.store.getState().draft.content.source===expected,content);
  await verifyVectorEditorGeometry(page,out,check);
  await page.getByRole('button',{name:'阅读预览',exact:true}).click();
  const preview=page.locator('.markdown-preview-body');
  await preview.waitFor();
  await page.waitForFunction(()=>document.querySelector('.markdown-preview-body > .vector-document-paint')?.textContent.includes('原文保留'));
  check('reading preview has SVG source glyphs and retains original Markdown content',await preview.locator('strong').textContent()==='强调' && await preview.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)'));
  const previewPaint=preview.locator(':scope > .vector-document-paint');
  const previewBefore=await preview.screenshot();
  await previewPaint.evaluate(node=>{node.style.visibility='hidden';});
  check('reading preview SVG changes visible pixels without native glyph fallback',!previewBefore.equals(await preview.screenshot()));
  await previewPaint.evaluate(node=>{node.style.visibility='';});
  await page.screenshot({path:path.join(out,'editor-reading-svg.png')});
  await page.getByRole('button',{name:'阅读预览',exact:true}).click();
  await editor.waitFor();
  check('cross-mode SVG display preserves the exact original native editor element',await editor.evaluate(node=>node===window.vectorEditorWitness));
  await page.getByRole('button',{name:'撤销编辑',exact:true}).click();
  await page.waitForFunction(()=>window.vectorAcceptance.store.getState().draft.content.source==='SVG 回归正文');
  check('SVG source and reading mode share the original undo stack',true);
  await verifyVectorComposition(page,editor,source.locator('.cm-editor'),check,'Markdown');
  if(process.argv.includes('--native-bulk-input')) await benchmarkNativeEditor(page,out,check,true);
}

export async function benchmarkNativeEditor(page,out,check,vector) {
  const source=page.locator('.markdown-source'), editor=source.locator('.cm-content');
  const paint=source.locator('.cm-editor > .vector-document-paint');
  // A real native input transaction, never a second source model or DOM rewrite.
  const large=Array.from({length:4000},(_,i)=>`SVG line ${i} 中文正文 immutable source abcdefghijklmnopqrstuvwxyz`).join('\n');
  await editor.focus();await page.keyboard.press('Control+a');
  const started=Date.now();await page.keyboard.insertText(large);
  await page.waitForFunction(expected=>window.vectorAcceptance.store.getState().draft.content.source===expected,large);
  if(vector) await page.waitForFunction(()=>document.querySelector('.markdown-source .cm-editor > .vector-document-paint')?.textContent.includes('SVG line'));
  const elapsed=Date.now()-started;
  await page.evaluate(()=>{
    window.vectorEditorInputSamples=[];
    window.vectorEditorSample=()=>{const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.vectorEditorInputSamples.push(performance.now()-start)));};
    document.querySelector('.cm-content').addEventListener('beforeinput',window.vectorEditorSample,true);
  });
  for(let i=1;i<=12;i++) {
    await page.keyboard.insertText('x');
    await page.waitForFunction(count=>window.vectorEditorInputSamples.length>=count,i);
  }
  const samples=await page.evaluate(()=>{
    document.querySelector('.cm-content').removeEventListener('beforeinput',window.vectorEditorSample,true);
    return window.vectorEditorInputSamples;
  });
  const expected=large+'x'.repeat(12);
  const scroller=source.locator('.cm-scroller');
  await scroller.evaluate(node=>{node.scrollTop=node.scrollHeight;});
  if(vector) await page.waitForFunction(()=>document.querySelector('.markdown-source .cm-editor > .vector-document-paint')?.textContent.includes('SVG line 3999'));
  check('long Markdown SVG uses CodeMirror virtualization and retains the full source',await editor.locator('.cm-line').count()<200 && (!vector || await paint.locator('text').count()<500) && await page.evaluate(expected=>window.vectorAcceptance.store.getState().draft.content.source===expected,expected));
  fs.writeFileSync(path.join(out,'editor-long-input.json'),JSON.stringify({characters:large.length,inputAndInitialPaintMs:elapsed,inputSamples:samples,visibleLines:await editor.locator('.cm-line').count(),svgTextNodes:await paint.locator('text').count()}));
  check('long Markdown single-character native input to second rAF p95 stays within 50ms',[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]<=50);
  await page.screenshot({path:path.join(out,'editor-source-long.png')});
  await page.getByRole('button',{name:'撤销编辑',exact:true}).click();
  await page.waitForFunction(()=>window.vectorAcceptance.store.getState().draft.content.source==='SVG 回归正文');
  check('long SVG editor input undoes as the original native transaction without replacing EditorView',await editor.evaluate(node=>node===window.vectorEditorWitness));
  await page.screenshot({path:path.join(out,'editor-source-svg.png')});
}
