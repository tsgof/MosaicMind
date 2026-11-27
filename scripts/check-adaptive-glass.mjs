// Real Cherry host + memory-only synthetic repository, never the installed app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { checkAdaptiveGlass } from './glass-editor-cases.mjs';
import { glassEditorStress, glassPerformance } from './glass-editor-stress.mjs';
import { glassClarityCases } from './glass-clarity-cases.mjs';
import { glassSpacingCases } from './glass-spacing-cases.mjs';
import { splitScrollbarCases } from './split-scrollbar-cases.mjs';
import { navigationBackgroundCases } from './navigation-background-cases.mjs';
import { outlineLayoutCases } from './outline-layout-cases.mjs';
import { grainGlassCases } from './glass-grain-cases.mjs';

const out = path.resolve('docs/audit/adaptive-glass-browser-' + Date.now()); fs.mkdirSync(out, { recursive: true });
const require = createRequire(path.resolve(process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/browser-runtime/node_modules', '__glass__.cjs'));
const { chromium } = require('playwright');
const entry = cherryWorkbenchEntry('# 玻璃验收\n\n真实编辑器合成文档。').replace(
  'const settings=createMarkdownSettings(async()=>({get:async()=>null,set:async()=>undefined}));',
  `window.glassPersistence={fail:false,saved:null};
const settings=createMarkdownSettings(async()=>({get:async()=>window.glassPersistence.saved,set:async(_,value)=>{if(window.glassPersistence.fail)throw Error('synthetic settings failure');window.glassPersistence.saved=structuredClone(value);}}));`);
assert.ok(entry.includes('window.glassPersistence={')); fs.writeFileSync(path.join(out, 'editor.tsx'), entry);
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html data-theme="light"><meta charset="utf-8"><link rel="icon" href="data:,"><div id="root"></div><script type="module" src="./editor.tsx"></script><style>html,body{margin:0;height:100%;overflow:hidden}#root{display:flex;height:100dvh}</style></html>');
const server = await createServer({ optimizeDeps: { entries: [path.join(out, 'index.html')] }, server: { host: '127.0.0.1', port: 19881, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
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
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:19881/')) errors.push('Unexpected network request: ' + r.url()); });
  await page.addInitScript(() => window.glassProbe = { samples: [], solves: [] });
  // Timers exist only in this isolated harness response; product sources and
  // production bundles carry no acceptance hooks or continuous instrumentation.
  for (const [file, name, log] of [['imageSamples.ts', 'sampleRegion', 'samples'], ['color.ts', 'glassMaterial', 'solves']]) {
    await page.route('**/src/editor/glass/' + file, async route => {
      const response = await route.fetch(), body = await response.text(), marker = 'function ' + name + '(';
      assert.ok(body.includes(marker));
      await route.fulfill({ response, body: body.replace(marker, 'function ' + name + 'Core(') + `\nexport function ${name}(...args){const t=performance.now();const result=${name}Core(...args);window.glassProbe.${log}.push(performance.now()-t);return result;}` });
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:19881/' + path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/'));
  await page.locator('.cm-content').waitFor({ state: 'attached' });
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  if (process.argv.includes('--grain-only')) {
    await grainGlassCases(page, check, out);
  } else if (process.argv.includes('--navigation-background-only')) {
    await navigationBackgroundCases(page, check, out);
    await outlineLayoutCases(page, check, out);
  } else {
  const spacingOnly = process.argv.includes('--spacing-only');
  if (spacingOnly) {
    await page.getByRole('button', { name: '页面与阅读', exact: true }).click();

    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('glass');
    await page.keyboard.press('Escape');
  } else {
    await checkAdaptiveGlass(page, check, out, { negative: process.argv.includes('--negative-control'), quick: process.argv.includes('--quick') });
    await glassClarityCases(page, check, out);
  }
  await glassSpacingCases(page, check, out);
  if (!spacingOnly && !process.argv.includes('--quick')) { await glassEditorStress(page, check, out); await glassPerformance(page, check, out); }
  await splitScrollbarCases(page, check, out);
  }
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
