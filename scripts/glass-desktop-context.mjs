import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
export async function glassDesktopContext(manifestPath, connectOptions) {
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
  assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/);
  assert.ok(Number.isSafeInteger(m.pid) && m.pid > 0);
  const p = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${m.pid} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  assert.equal(p.Id, m.pid); assert.equal(p.Path.toLowerCase(), m.executable.toLowerCase()); assert.equal(Date.parse(p.startedAt), Date.parse(m.startedAt));
  const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/__glass__.cjs'));
  const { chromium } = require('playwright'); const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port, connectOptions);
  const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost')); assert.ok(page); page.setDefaultTimeout(20000);
  const id = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  assert.equal(id.appId, m.appId); assert.equal(id.pid, m.pid);
  assert.equal(id.database.toLowerCase(), path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, 'verified-identity.json'), JSON.stringify({ ...id, ...p }, null, 2));
  return { m, page, browser };
}
