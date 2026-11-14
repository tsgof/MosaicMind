// Fresh, independently identified desktop app only. All writes use the real UI.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { verifyVectorComposition } from './vector-composition-browser.mjs';
import { verifyVectorDatesDesktop } from './vector-dates-desktop.mjs';
import { verifyVectorEditorGeometry } from './vector-editor-geometry-browser.mjs';
import { verifyVectorFieldChrome } from './vector-field-chrome-browser.mjs';
const m=JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
assert.match(m.appId,/^com\.mosaicmind\.releasesmoke\.appearance\d+$/);
const require=createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const {chromium}=require('playwright');
const browser=await chromium.connectOverCDP('http://127.0.0.1:'+m.port);
const page=browser.contexts()[0].pages().find(p=>p.url().includes('tauri.localhost'));
const checks=[],errors=[];
const check=(name,value)=>{checks.push({name,passed:!!value});assert.ok(value,name);};
page.on('pageerror',e=>errors.push(e.message));
page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
try {
  const id=await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('draft_recovery_environment',{}));
  const processInfo=JSON.parse(execFileSync('powershell',['-NoProfile','-Command',`Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`],{encoding:'utf8'}));
  assert.equal(id.pid,m.pid);assert.equal(id.appId,m.appId);
  assert.equal(processInfo.Path.toLowerCase(),m.executable.toLowerCase());assert.equal(Date.parse(processInfo.startedAt),Date.parse(m.startedAt));
  assert.equal(id.database.toLowerCase(),path.join(process.env.APPDATA,m.appId,'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out,'verified-identity.json'),JSON.stringify({...id,...processInfo},null,2));
  const title=page.getByRole('textbox',{name:'笔记标题',exact:true});
  if(!await title.count()) await page.getByRole('button',{name:'新建笔记',exact:true}).last().click();
  await title.fill('隔离 SVG 正文');
  await verifyVectorFieldChrome(page,title,m.out,check,'title');
  await page.getByRole('button',{name:'设置',exact:true}).click();
  await page.getByRole('dialog',{name:'工作台设置'}).getByRole('combobox').first().selectOption('standard');
  await page.getByRole('button',{name:'关闭设置',exact:true}).click();
  const editor=page.locator('.cm-content'),root=page.locator('.cm-editor');
  const source='SVG 桌面正文\tSVG source '+ '长行 native geometry '.repeat(20)+'\n\n# 原生会话\n\n保留 **原文** 与撤销。';
  await editor.focus();await page.keyboard.insertText(source);
  await page.waitForFunction(()=>document.querySelector('.cm-editor > svg')?.textContent.includes('SVG 桌面正文'));
  await editor.evaluate(node=>{window.vectorDesktopWitness=node;});
  check('desktop source uses SVG glyphs',await editor.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)'));
  await editor.blur();
  const layer=root.locator(':scope > .vector-document-paint'),painted=await root.screenshot();
  await layer.evaluate(node=>{node.style.visibility='hidden';});
  check('desktop hidden SVG removes glyph pixels without HTML fallback',!painted.equals(await root.screenshot()));
  await layer.evaluate(node=>{node.style.visibility='';});
  await verifyVectorEditorGeometry(page,m.out,check);
  await verifyVectorComposition(page,editor,root,check,'desktop Markdown');
  check('desktop composition retains the original EditorView DOM',await editor.evaluate(node=>node===window.vectorDesktopWitness));
  await page.keyboard.press('Control+s');
  await page.waitForFunction(async expected=>{
    const rows=await window.__TAURI_INTERNALS__.invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query:'SELECT content_json FROM notes WHERE title=? AND deleted_at IS NULL',values:['隔离 SVG 正文']});
    return rows.some(row=>JSON.parse(row.content_json).source===expected);
  },source);
  check('desktop UI save persists exact source through the native SQLite path',true);
  await page.getByRole('button',{name:'阅读预览',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.markdown-preview-body > svg')?.textContent.includes('SVG 桌面正文'));
  await page.screenshot({path:path.join(m.out,'desktop-reading-svg.png')});
  await page.getByRole('button',{name:'阅读预览',exact:true}).click();
  check('desktop mode switch retains original EditorView',await editor.evaluate(node=>node===window.vectorDesktopWitness));
  await page.screenshot({path:path.join(m.out,'desktop-source-svg.png')});
  if(process.argv.includes('--dates')) await verifyVectorDatesDesktop(page,m.out,check);
  check('desktop browser console has no errors',errors.length===0);
} finally {
  fs.writeFileSync(path.join(m.out,'vector-desktop-results.json'),JSON.stringify({checks,errors,realSystemIME:'pending',screenReader:'pending'},null,2));
  // Disconnect only; the separately verified close helper performs normal close.
  await browser.close();
}
console.log(JSON.stringify({out:m.out,passed:checks.length,errors}));
