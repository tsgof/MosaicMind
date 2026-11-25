// Isolated Edge and synthetic in-memory Repository only. Never opens the user's DB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { checkQuickNavigation } from './quick-navigation-browser-cases.mjs';
import { checkNavigationRail } from './quick-navigation-rail-cases.mjs';
const out = path.resolve('docs/audit/quick-navigation-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const runtime = process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/browser-runtime/node_modules';
const require = createRequire(runtime ? path.resolve(runtime, '__navigation__.cjs') : import.meta.url);
const { chromium } = require('playwright');
const liveJump = process.argv.includes('--live-jump-only') ? await import('./quick-navigation-live-jump.mjs') : null;
const branch = process.argv.includes('--branches-only') ? await import('./quick-navigation-branch-cases.mjs') : null;
fs.writeFileSync(path.join(out, 'entry.tsx'), cherryWorkbenchEntry(branch ? branch.branchFixture : liveJump ? liveJump.liveJumpFixture(fs.readFileSync('markdown-test-suite.md', 'utf8')) : '第一段。\r\n\r\n第二段。'));
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html lang="zh"><meta charset="UTF-8"><link rel="icon" href="data:,"><div id="root"></div><script type="module" src="./entry.tsx"></script><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex;width:100%;height:100dvh}</style></html>');
const server = await createServer({ optimizeDeps: { include: ['@floating-ui/react'], entries: [path.join(out, 'index.html')] }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
await server.listen();
const executable = process.env.MOSAICMIND_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'browser-profile');
const child = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' }));
let browser, processInfo;
const errors = [], checks = [];
try {
  processInfo = identity();
  assert.equal(path.normalize(processInfo.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
  assert.ok(processInfo.CommandLine.includes(profile) && processInfo.CreationDate);
  fs.writeFileSync(path.join(out, 'identity.json'), JSON.stringify(processInfo, null, 2));
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(activePort); i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(fs.existsSync(activePort));
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + Number(fs.readFileSync(activePort, 'utf8').split('\n')[0]));
  const page = browser.contexts()[0].pages()[0];
  await page.addInitScript(() => document.addEventListener('wheel', event => { const path = event.composedPath().slice(0, 6).map(e => `${e.tagName}.${e.className}`); setTimeout(() => { window.quickLastWheel = { path, x: event.clientX, y: event.clientY, delta: event.deltaY, prevented: event.defaultPrevented }; }, 0); }, { capture: true, passive: true }));
  await page.addInitScript(() => document.addEventListener('scroll', event => {
    const node = event.target;
    if (!(node instanceof HTMLElement) || !node.matches('.cm-scroller,.markdown-native-input,.markdown-preview-pane')) return;
    window.quickScrollTrace = [...(window.quickScrollTrace ?? []), { target: node.className, top: node.scrollTop, at: performance.now() }].slice(-30);
  }, { capture: true, passive: true }));
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text() + " " + message.location().url); });
  const negative = process.argv.includes('--locate-negative-control') ? ['cherry/useQuickNavigation.ts', 'const side =', 'return true; const side =']
    : process.argv.includes('--validation-negative-control') ? ['quickNavigation.ts', 'function resolveNavigationAnchor(source, entries, anchor, sourceHash = navigationHash(source)) {', 'function resolveNavigationAnchor(source, entries, anchor, sourceHash = navigationHash(source)) { return entries[0] ?? null;']
    : process.argv.includes('--live-jump-negative-control') ? ['cherry/liveNavigationViewport.ts', 'if (!frameWindow) return;', 'return;']
    : process.argv.includes('--tab-order-negative-control') ? ['cherry/QuickNavigation.tsx', 'tabIndex: tabStop === entry.id ? 0 : -1', 'tabIndex: 0']
    : process.argv.includes('--bookmark-panel-negative-control') ? ['cherry/QuickNavigation.tsx', '!model.outlineOpen && !onlyBookmarks', '!model.outlineOpen'] : null;
  if (negative) await page.route('**/src/editor/' + negative[0], async route => {
    const response = await route.fetch(), original = await response.text();
    assert.ok(original.includes(negative[1]), 'negative control intercepts production logic');
    await route.fulfill({ response, body: original.replace(negative[1], negative[2]) });
  });
  await page.setViewportSize({ width: 1360, height: 920 });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/` + path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/'));
  await page.getByRole('textbox', { name: '笔记正文' }).waitFor();
  if (!branch) await page.evaluate(() => window.editorAcceptance.settings.getState().change({ quickNavigationStyle: 'classic' }));
  if (process.argv.includes('--spacing-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button { min-height: 14px !important; }' });
  if (process.argv.includes('--feedback-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button i { opacity: .55 !important; background: var(--muted) !important; }' });
  if (process.argv.includes('--stretch-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button i { transform: none !important; }' });
  if (process.argv.includes('--direction-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button i { transform-origin: center !important; }' });
  if (process.argv.includes('--scrollbar-negative-control')) await page.addStyleTag({ content: '.cherry-markdown-panel .cm-scroller::-webkit-scrollbar { width: 18px !important; }' });
  if (process.argv.includes('--neighbor-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button:not([data-preview="true"]) i { transform: none !important; }' });
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  const shot = name => page.screenshot({ path: path.join(out, name + '.png') });
  const feedbackControl = ['--direction-negative-control', '--feedback-negative-control'].some(flag => process.argv.includes(flag));
  if (branch) {
    if (process.argv.includes('--branch-indent-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button { padding-left: 4px !important; }' });
    if (process.argv.includes('--branch-gap-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items > button { margin-top: 0 !important; }' });
    await branch.checkNavigationBranches(page, check, shot);
  } else if (liveJump) {
    await liveJump.checkLiveNavigationJump(page, check, shot);
  } else if (process.argv.includes('--keyboard-only')) {
    const { checkNavigationKeyboard } = await import('./quick-navigation-keyboard-cases.mjs');
    await checkNavigationKeyboard(page, check, shot);
  } else await (process.argv.includes('--rail-layout-only') && !feedbackControl ? checkNavigationRail : checkQuickNavigation)(page, check, shot);
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} browser checks passed; ${out}`);
} catch (error) {
  const state = browser && await browser.contexts()[0].pages()[0].evaluate(() => ({ text: document.body.innerText, quick: [...document.querySelectorAll('[data-quick-id]')].map(e => ({ id: e.dataset.quickId, text: e.textContent })), mode: document.querySelector('.markdown-panes')?.dataset.mode,
    lastWheel: window.quickLastWheel, scrollTrace: window.quickScrollTrace, previewWheel: window.quickNavigationWheel, previewTop: document.querySelector('.markdown-preview-pane')?.scrollTop, sourceTop: document.querySelector('.markdown-native-input')?.scrollTop, cmTop: window.editorAcceptance.view().scrollDOM.scrollTop, cmHeight: window.editorAcceptance.view().scrollDOM.scrollHeight })).catch(() => null);
  fs.writeFileSync(path.join(out, 'failure.json'), JSON.stringify({ error: String(error.stack ?? error), checks, errors, state }, null, 2));
  if (browser) await browser.contexts()[0].pages()[0].screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  try {
    const current = identity();
    if (processInfo && current.ProcessId === processInfo.ProcessId && current.ExecutablePath === processInfo.ExecutablePath && current.CreationDate === processInfo.CreationDate && current.CommandLine.includes(profile)) {
      if (browser) await (await browser.contexts()[0].newCDPSession(browser.contexts()[0].pages()[0])).send('Browser.close').catch(() => {});
      else child.kill();
    }
  } finally { await browser?.close().catch(() => {}); await server.close(); }
}
