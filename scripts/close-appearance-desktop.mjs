// Gracefully close only the exact independent synthetic process in a verified manifest.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.(?:appearance|markdown20261018\.t12\.(?:pdf|videocover|shortcuts))\d+$/);
const processInfo = () => {
  try {
    const result = execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} -ErrorAction SilentlyContinue | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }).trim();
    return result ? JSON.parse(result) : null;
  } catch (error) { if (error.status === 1 && !error.stdout?.length && !error.stderr?.length) return null; throw error; }
};
const observedProcess = processInfo(); assert.ok(observedProcess, 'Manifest process is no longer running'); assert.equal(observedProcess.Id, m.pid);
assert.equal(observedProcess.Path.toLowerCase(), m.executable.toLowerCase()); assert.equal(Date.parse(observedProcess.startedAt), Date.parse(m.startedAt));
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
const id = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
assert.equal(id.appId, m.appId); assert.equal(id.pid, m.pid);
assert.equal(id.database.toLowerCase(), path.join(globalThis.process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
// External Markdown verifies its private checkpoint by cold restart, never SQLite.
const external = process.argv.includes('--external-markdown');
if (external) {
  assert.match(path.basename(m.out), /^external-md-desktop-\d+$/u);
  assert.equal(path.dirname(m.fixture), m.out);
}
let durable = false;
for (let i = 0; i < 12 && !durable && !external; i++) {
  durable = await page.evaluate(async () => {
    const element = document.querySelector('.cm-content'); if (!element) return true;
    const source = element.cmTile.root.view.state.doc.toString();
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT content_json FROM notes WHERE deleted_at IS NULL', values: [] });
    return rows.some(row => JSON.parse(row.content_json).source?.replaceAll('\r\n', '\n') === source);
  });
  if (!durable) await page.waitForTimeout(250);
}
assert.ok(external || durable, 'Synthetic draft must be durable before closure');
fs.writeFileSync(path.join(m.out, `pre-close-${m.pid}.json`), JSON.stringify({ ...m, ...id, durable }, null, 2));
let closeError = null;
await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' })).catch(e => { closeError = String(e); });
await browser.close();
let actual;
for (let i = 0; i < 12; i++) { actual = processInfo(); if (!actual) break; await new Promise(resolve => setTimeout(resolve, 500)); }
assert.equal(actual, null, 'Normal close must finish; this helper never force terminates');
const result = { closed: true, forced: false, privateCheckpointValidatedByRestartTest: external, pid: m.pid, appId: m.appId, durable, closeError };
fs.writeFileSync(path.join(m.out, `close-${m.pid}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
