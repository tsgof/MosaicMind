// Real Cherry host + memory-only synthetic repository, never the installed app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { imageThemeCases } from './image-theme-cases.mjs';
import { themeSeedPickerCases } from './image-theme-seed-picker-cases.mjs';

const out = path.resolve('docs/audit/image-theme-browser-' + Date.now()); fs.mkdirSync(out, { recursive: true });
const require = createRequire(path.resolve(process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/browser-runtime/node_modules', '__glass__.cjs'));
const { chromium } = require('playwright');
const entry = cherryWorkbenchEntry('# 玻璃验收\n\n真实编辑器合成文档。').replace(
  'const settings=createMarkdownSettings(async()=>({get:async()=>null,set:async()=>undefined}));',
  `window.glassPersistence={fail:false,saved:null};
const settings=createMarkdownSettings(async()=>({get:async()=>window.glassPersistence.saved,set:async(_,value)=>{if(window.glassPersistence.fail)throw Error('synthetic settings failure');window.glassPersistence.saved=structuredClone(value);}}));`);
assert.ok(entry.includes('window.glassPersistence={')); fs.writeFileSync(path.join(out, 'editor.tsx'), entry);
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html data-theme="light"><meta charset="utf-8"><link rel="icon" href="data:,"><div id="root"></div><script type="module" src="./editor.tsx"></script><style>html,body{margin:0;height:100%;overflow:hidden}#root{display:flex;height:100dvh}</style></html>');
const server = await createServer({ optimizeDeps: { entries: [path.join(out, 'index.html')] }, server: { host: '127.0.0.1', port: 19943, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
await server.listen();
const executable = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', profile = path.join(out, 'profile');
const child = spawn(executable, ['--headless=new', '--disable-extensions', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' }));
let browser, verified;
const checks = [], errors = [];
try {
  verified = identity(); assert.equal(path.normalize(verified.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase()); assert.ok(verified.CommandLine.includes(profile)); assert.ok(verified.CreationDate);
  fs.writeFileSync(path.join(out, 'identity.json'), JSON.stringify(verified, null, 2));
  const active = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(active); i++) await new Promise(r => setTimeout(r, 100));
  const port = Number(fs.readFileSync(active, 'utf8').split('\n')[0]);
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  const page = browser.contexts()[0].pages()[0]; page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:19943/')) errors.push('Unexpected network request: ' + r.url()); });
  await page.route('**/src/theme/ImageThemeForeground.tsx', async route => {
    const response = await route.fetch(), body = await response.text();
    assert.ok(body.includes('const schedule = () => {'));
    await route.fulfill({ response, body: body.replace('const schedule = () => {', 'const schedule = () => { if(window.__freezeTheme) return;') });
  });
  await page.route('**/src/theme/foreground.ts', async route => {
    const response = await route.fetch(), body = await response.text();
    assert.ok(body.includes('function paintForeground('));
    const extra = `\nexport function paintForeground(...args){const value=paintForegroundCore(...args);window.__themePaintCount=(window.__themePaintCount||0)+1;window.__lastThemePaint=value;window.__lastPaintMaterial=[args[2].readingEnhancement.mode,args[2].readingPlate.tone];return value;}`;
    await route.fulfill({ response, body: body.replace('function paintForeground(', 'function paintForegroundCore(').replace('export {\n  paintForeground\n}', 'export {\n  paintForegroundCore\n}') + extra });
  });
  if (process.argv.includes('--plate-sampling-negative-control')) {
    await page.route('**/src/theme/material.ts', async route => {
      const response = await route.fetch(), body = await response.text();
      const original = /if \(knownPlate\) layers\.push\(computed\.getPropertyValue\(["']--plate-paint["']\)\);/;
      if (!original.test(body)) { errors.push('Negative control did not intercept the actual reading plate sampler'); await route.fulfill({ response }); return; }
      await route.fulfill({ response, body: body.replace(original, '') });
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:19943/' + path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/'));
  await page.locator('.cm-content').waitFor({ state: 'attached' });
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  if (process.argv.includes('--seed-picker-only')) await themeSeedPickerCases(page, check, name => page.screenshot({ path: path.join(out, name + '.png') }));
  else if (process.argv.some(arg => ['--rail-theme-only', '--rail-theme-negative-control'].includes(arg))) {
    const { checkNavigationTheme } = await import('./navigation-theme-cases.mjs');
    await checkNavigationTheme(page, check, out);
  } else await imageThemeCases(page, check, out, process.argv.includes('--negative-control'));
  check('console/page errors = 0', errors.length === 0);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} checks passed: ${out}`);
} catch (error) {
  fs.writeFileSync(path.join(out, 'failure.json'), JSON.stringify({ error: String(error.stack), checks, errors }, null, 2));
  if (browser) await browser.contexts()[0].pages()[0].screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  const current = identity();
  if (verified?.ProcessId === current.ProcessId && verified.CreationDate === current.CreationDate && current.ExecutablePath === verified.ExecutablePath && current.CommandLine.includes(profile)) {
    if (browser) { const cdp = await browser.contexts()[0].newCDPSession(browser.contexts()[0].pages()[0]); await cdp.send('Browser.close').catch(() => {}); }
    else child.kill();
  }
  await browser?.close().catch(() => {}); await server.close();
}
