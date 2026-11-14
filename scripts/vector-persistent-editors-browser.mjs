import fs from 'node:fs';
import path from 'node:path';
import { verifyVectorComposition } from './vector-composition-browser.mjs';
import { verifyVectorFieldComposition } from './vector-field-composition-browser.mjs';

export async function verifyPersistentVectorEditors(page,out,check,{baseline=false}={}) {
  await page.evaluate(()=>window.mountPersistentVectorEditors());
  const host=page.locator('#vector-editor-fixture');
  const listItem=title=>host.locator('.note-list-item').filter({hasText:title}).first();
  await listItem('SVG 100k').waitFor();
  const started=Date.now();await listItem('SVG 100k').click();
  const editor=host.locator('.cm-content');
  await editor.waitFor();
  await verifyVectorFieldComposition(page,host.getByRole('textbox',{name:'笔记标题',exact:true}),out,check,'title');
  const paint=host.locator('.cm-editor > .vector-document-paint');
  if(!baseline) await page.waitForFunction(()=>document.querySelector('#vector-editor-fixture .cm-editor > svg')?.textContent.includes('SVG source'));
  const open100kMs=Date.now()-started;
  await editor.evaluate(node=>{window.vectorPersistentWitness=node;});
  await editor.focus();await page.keyboard.press('Control+Home');
  const profiler=process.argv.includes('--editor-profile')?await page.context().newCDPSession(page):null;
  if(profiler) { await profiler.send('Profiler.enable');await profiler.send('Profiler.start'); }
  await page.evaluate(()=>{
    window.vectorPersistentSamples=[];
    window.vectorPersistentInput=()=>{const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.vectorPersistentSamples.push(performance.now()-start)));};
    document.querySelector('#vector-editor-fixture .cm-content').addEventListener('beforeinput',window.vectorPersistentInput,true);
  });
  for(let i=1;i<=12;i++) { await page.keyboard.insertText('x');await page.waitForFunction(count=>window.vectorPersistentSamples.length>=count,i); }
  const samples=await page.evaluate(()=>{
    document.querySelector('#vector-editor-fixture .cm-content').removeEventListener('beforeinput',window.vectorPersistentInput,true);return window.vectorPersistentSamples;
  });
  const p95=[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
  if(profiler) { const {profile}=await profiler.send('Profiler.stop');fs.writeFileSync(path.join(out,'editor-input.cpuprofile'),JSON.stringify(profile));await profiler.detach(); }
  fs.writeFileSync(path.join(out,'editor-repository-performance.json'),JSON.stringify({renderer:baseline?'native':'SVG',open100kMs,inputSamples:samples,p95}));
  check('100k native editor input to second rAF p95 is at most 50ms',p95<=50);
  check('100k SVG input preserves exact source and the native editor DOM',await editor.evaluate(node=>node===window.vectorPersistentWitness) && await page.evaluate(()=>{
    const s=window.vectorPersistentEditors;return s.store.getState().draft.content.source==='x'.repeat(12)+s.source100k;
  }));
  await page.keyboard.press('Control+s');
  await page.waitForFunction(()=>window.vectorPersistentEditors.store.getState().saveStatus==='saved');
  check('SVG editor save commits the exact native draft through SQLite CAS and Repository',await page.evaluate(async()=>{
    const s=window.vectorPersistentEditors,note=await s.repository.get(s.notes.small.id);
    return note.revision===2 && note.content.source==='x'.repeat(12)+s.source100k;
  }));
  await host.getByRole('button',{name:'撤销编辑',exact:true}).click();
  await page.waitForFunction(()=>{const s=window.vectorPersistentEditors;return s.store.getState().draft.content.source===s.source100k;});
  check('saved long source keeps original native undo history',await editor.evaluate(node=>node===window.vectorPersistentWitness));
  if(baseline) { await page.evaluate(()=>window.unmountPersistentVectorEditors());return; }
  const oneMiBStart=Date.now();await listItem('SVG 1MiB').click();
  await page.waitForFunction(()=>window.vectorPersistentEditors.store.getState().active?.title==='SVG 1MiB');
  await editor.waitFor();
  await page.waitForFunction(()=>document.querySelector('#vector-editor-fixture .cm-editor > svg')?.textContent.includes('SVG 1MiB'));
  const open1mMs=Date.now()-oneMiBStart;
  fs.writeFileSync(path.join(out,'editor-repository-open-1m.json'),JSON.stringify({bytes:1048576,open1mMs,visibleLines:await editor.locator('.cm-line').count(),svgTexts:await paint.locator('text').count()}));
  check('1MiB source opening and SVG projection stay within two seconds',open1mMs<=2000);
  check('1MiB editor keeps bounded virtual DOM and SVG while retaining exact source',await editor.locator('.cm-line').count()<200 && await paint.locator('text').count()<500 && await page.evaluate(()=>{const s=window.vectorPersistentEditors;return s.store.getState().draft.content.source===s.source1m;}));
  await host.locator('.cm-scroller').evaluate(node=>{node.scrollTop=node.scrollHeight;});
  await page.screenshot({path:path.join(out,'editor-repository-1m.png')});
  await listItem('SVG Legacy').click();
  const legacy=host.locator('.tiptap');await legacy.waitFor();
  const legacyPaint=legacy.locator('..').locator('..').locator(':scope > .vector-document-paint');
  await page.waitForFunction(()=>document.querySelector('#vector-editor-fixture .tiptap')?.closest('[data-vector-document]')?.querySelector('svg')?.textContent.includes('旧 TipTap 原始正文'));
  await legacy.evaluate(node=>{window.vectorLegacyWitness=node;});
  check('legacy TipTap SVG display retains its original format and native editable DOM',await legacy.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)') && await page.evaluate(()=>window.vectorPersistentEditors.store.getState().draft.content.format==='tiptap'));
  const before=await legacy.locator('..').locator('..').screenshot();
  await legacyPaint.evaluate(node=>{node.style.visibility='hidden';});
  check('legacy TipTap SVG changes pixels without native HTML glyph fallback',!before.equals(await legacy.locator('..').locator('..').screenshot()));
  await legacyPaint.evaluate(node=>{node.style.visibility='';});
  await legacy.focus();await page.keyboard.press('Control+End');await page.keyboard.insertText(' SVG 编辑');
  await page.waitForFunction(()=>JSON.stringify(window.vectorPersistentEditors.store.getState().draft.content.document).includes('SVG 编辑'));
  await host.getByRole('button',{name:'撤销编辑',exact:true}).click();
  await page.waitForFunction(()=>!JSON.stringify(window.vectorPersistentEditors.store.getState().draft.content.document).includes('SVG 编辑'));
  check('legacy SVG editing uses the same TipTap DOM and native undo without converting the document',await legacy.evaluate(node=>node===window.vectorLegacyWitness) && await page.evaluate(()=>window.vectorPersistentEditors.store.getState().draft.content.format==='tiptap'));
  await verifyVectorComposition(page,legacy,legacy.locator('..').locator('..'),check,'TipTap');
  await page.screenshot({path:path.join(out,'editor-legacy-svg.png')});
  await page.evaluate(()=>window.unmountPersistentVectorEditors());
}
