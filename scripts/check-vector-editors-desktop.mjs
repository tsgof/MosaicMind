import { verifyNativeDesktop } from './render-native-desktop.mjs';
// Fresh, independently identified desktop app only. All writes use the real UI.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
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
  await verifyNativeDesktop(page,m.out,check);
  check('desktop browser console has no errors',errors.length===0);
} finally {
  fs.writeFileSync(path.join(m.out,'vector-desktop-results.json'),JSON.stringify({checks,errors,realSystemIME:'pending',screenReader:'pending'},null,2));
  // Disconnect only; the separately verified close helper performs normal close.
  await browser.close();
}
console.log(JSON.stringify({out:m.out,passed:checks.length,errors}));
