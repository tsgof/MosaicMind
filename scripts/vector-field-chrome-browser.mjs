import path from 'node:path';
import fs from 'node:fs';

/** Keyboard edits/selection stay on the original input. Freeze only the SVG
 * blink animation while comparing pixels, never replace its coordinates. */
export async function verifyVectorFieldChrome(page, input, out, check, name) {
  const host = input.locator('..');
  await input.focus();
  await input.press('Control+Home');
  const caret = host.locator('.vector-field-caret');
  await caret.waitFor();
  await caret.evaluate(node => { node.style.animation = 'none'; });
  check(`${name} native caret and focus drawing are transparent`, await input.evaluate(node =>
    getComputedStyle(node).caretColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(node).outlineStyle === 'none' && getComputedStyle(node.parentElement).outlineStyle === 'none'));
  const start = await caret.evaluate(node => ({ x: Number(node.getAttribute('x')), y: Number(node.getAttribute('y')) }));
  await input.press('ArrowRight');
  await page.waitForFunction(({label,x}) => {
    const node = document.querySelector(`[aria-label="${label}"]`);
    return Number(node.parentElement.querySelector('.vector-field-caret')?.getAttribute('x')) > x + 1;
  }, {label:await input.getAttribute('aria-label'),x:start.x});
  check(`${name} SVG caret follows original keyboard selection`, await input.evaluate(node => node.selectionStart === 1 && node.selectionEnd === 1));
  await caret.evaluate(node => { node.style.animation = 'none'; });
  if(process.argv.includes('--field-caret-negative-control')) await caret.evaluate(node => {node.style.visibility='hidden';});
  const before = await host.screenshot();
  await caret.evaluate(node => { node.style.visibility = 'hidden'; });
  check(`${name} hiding SVG caret removes pixels without native fallback`, !before.equals(await host.screenshot()));
  await caret.evaluate(node => { node.style.visibility = ''; });
  const focus = host.locator('.vector-field-focus');
  const focusPixels = async () => {
    const box=await host.boundingBox(),viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
    const x=Math.max(0,box.x-5),y=Math.max(0,box.y-5);
    return page.screenshot({clip:{x,y,width:Math.min(viewport.width,box.x+box.width+5)-x,height:Math.min(viewport.height,box.y+box.height+5)-y}});
  };
  if(process.argv.includes('--field-focus-negative-control')) await focus.evaluate(node=>{node.style.visibility='hidden';});
  const focused = await focusPixels();
  await focus.evaluate(node => { node.style.visibility = 'hidden'; });
  check(`${name} hiding SVG focus removes pixels without CSS fallback`, !focused.equals(await focusPixels()));
  await focus.evaluate(node => { node.style.visibility = ''; });
  await input.press('Shift+ArrowRight');
  await caret.waitFor({state:'detached'});
  check(`${name} selection replaces SVG caret without changing native bounds`, await input.evaluate(node=>node.selectionStart===1 && node.selectionEnd===2));
  await input.press('Control+End');
  await host.locator('.vector-field-caret').waitFor();
  await page.screenshot({path:path.join(out,`field-${name}-chrome.png`)});
}

export async function verifyVectorFieldChromeFixture(page,out,check) {
  const originalViewport=page.viewportSize();
  const originalZoom=await page.evaluate(()=>document.documentElement.style.zoom);
  const oldTheme=await page.evaluate(()=>document.documentElement.dataset.theme);
  const fixture=page.locator('#vector-form-fixture');
  await fixture.evaluate(node=>{node.hidden=false;});
  const password=page.getByLabel('测试密码',{exact:true});
  await password.fill('native-svg-caret');
  await verifyVectorFieldChrome(page,password,out,check,'password');
  const text=page.getByLabel('测试多行',{exact:true});
  await text.fill('native SVG first\n第二行\n');
  await verifyVectorFieldChrome(page,text,out,check,'textarea');
  check('empty trailing line has an SVG caret inside the native textarea viewport',await text.locator('..').locator('.vector-field-caret').evaluate(node=>{
    const rect=node.getBoundingClientRect(),input=node.closest('.vector-field').querySelector('textarea').getBoundingClientRect();
    return rect.height>0 && rect.top>input.top && rect.bottom<=input.bottom;
  }));
  await text.fill(''); await text.press('ArrowRight');
  await text.locator('..').locator('.vector-field-caret').waitFor();
  check('empty textarea retains the original collapsed native selection',await text.evaluate(node=>node.value==='' && node.selectionStart===0 && node.selectionEnd===0));
  await text.fill(('native visible wrapped row '.repeat(8)+'\n').repeat(20));
  await text.press('Control+End');
  try { await page.waitForFunction(()=>{
    const input=document.querySelector('#vector-form-fixture textarea'),caret=input.parentElement.querySelector('.vector-field-caret');
    if(!caret)return false;
    const box=caret.getBoundingClientRect(),bounds=input.getBoundingClientRect();
    return input.scrollTop>0 && box.bottom<=bounds.bottom && box.top>=bounds.top;
  });
  check('SVG caret follows actual wrapped textarea scroll to its final empty row',await text.evaluate(node=>node.selectionStart===node.value.length));
  await page.emulateMedia({forcedColors:'active'});
  check('SVG focus uses the system high contrast highlight',await text.locator('..').locator('.vector-field-focus').evaluate(node=>getComputedStyle(node).stroke!=='none'));
  await page.screenshot({path:path.join(out,'field-chrome-contrast.png')});
  await page.emulateMedia({forcedColors:'none'});
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark';document.documentElement.style.zoom='1.5';});
  await page.setViewportSize({width:650,height:700});
  await text.press('Control+Home');await text.press('ArrowRight');
  await page.waitForFunction(()=>{
    const input=document.querySelector('#vector-form-fixture textarea'),caret=input.parentElement.querySelector('.vector-field-caret');
    if(!caret)return false;
    const box=caret.getBoundingClientRect(),bounds=input.getBoundingClientRect();
    return input.selectionStart===1 && box.width>=1.4 && box.height>10 && box.right<=innerWidth && box.top>=bounds.top && box.bottom<=bounds.bottom;
  });
  // Caret geometry changes replace its keyed SVG rect. Resolve from the stable
  // native textarea inside one browser evaluation, rather than measuring a
  // detached rect retained between locator resolution and evaluate.
  check('SVG caret remains visible in dark theme at 150 percent on a narrow viewport',await text.evaluate(input=>{
    const caret=input.parentElement.querySelector('.vector-field-caret');if(!caret)return false;
    const box=caret.getBoundingClientRect(),bounds=input.getBoundingClientRect();return input.selectionStart===1 && box.width>=1.4 && box.height>10 && box.right<=innerWidth && box.top>=bounds.top && box.bottom<=bounds.bottom;
  }));
  } catch(error) {
    await page.screenshot({path:path.join(out,'field-chrome-failure.png')});
    fs.writeFileSync(path.join(out,'field-chrome-failure.json'),JSON.stringify(await text.evaluate(input=>({input:input.getBoundingClientRect().toJSON(),scroll:input.scrollTop,selection:input.selectionStart,paint:input.parentElement.querySelector('.vector-field-paint').outerHTML,caret:input.parentElement.querySelector('.vector-field-caret')?.getBoundingClientRect().toJSON()})),null,2));
    throw error;
  }
  await page.screenshot({path:path.join(out,'field-chrome-dark-narrow.png')});
  await page.evaluate(({theme,zoom})=>{document.documentElement.style.zoom=zoom;if(theme===undefined)delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=theme;},{theme:oldTheme,zoom:originalZoom});
  if(originalViewport)await page.setViewportSize(originalViewport);
  await text.blur();
  await text.locator('..').locator('.vector-field-caret').waitFor({state:'detached'});
  check('blur removes the SVG caret while preserving the native textarea',await text.evaluate(node=>node.value.endsWith('\n') && document.activeElement!==node));
  await fixture.evaluate(node=>{node.hidden=true;});
}
